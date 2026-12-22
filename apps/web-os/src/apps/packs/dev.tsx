import { useEffect, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { AppHeader, BTN, BTN2, CARD as KIT_CARD, H, IN, LBL, ROOT, SEL, Switch, useLocal } from "./shared";

import { t as tr } from "../../lib/i18n";
import "../i18n/pack-dev";
import { I18nText } from "../../components/I18nText";
const TA = "min-h-28 w-full rounded-xl bg-white dark:bg-slate-900 p-2 font-mono text-sm text-slate-800 dark:text-slate-100 outline-none ring-1 ring-slate-300 dark:ring-slate-700 focus:ring-sky-500";

/* ---- B02 shared helpers (dev pack only) ---- */
const CARD = KIT_CARD + " flex flex-col gap-2";
const H2 = "text-sm font-semibold text-slate-900 dark:text-slate-100";
const SUB = "text-xs text-slate-500 dark:text-slate-400";
const CHIP = "rounded-full bg-slate-200 dark:bg-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-600";
const CHIP_ON = "rounded-full bg-sky-600 px-2.5 py-1 text-xs font-medium text-white";
function downloadText(name: string, text: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={CARD}>
      <div className={H2}>{title}</div>
      {children}
    </section>
  );
}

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
    if (!t) { setMsg(tr("コピーする内容がありません")); return; }
    void copyText(t).then((ok) => setMsg(ok ? tr("コピーしました") : tr("コピーに失敗しました")));
    window.setTimeout(() => setMsg(""), 2000);
  };
  return [msg, copy];
}
function bufToHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function bufToB64(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}

/* ---------------- ハッシュ生成 ---------------- */
const HASH_ALGOS = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"] as const;
export function HashApp() {
  const [text, setText] = useLocal("webos.hash.v1", "Hello, Web OS!");
  const [expect, setExpect] = useState("");
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [rawBufs, setRawBufs] = useState<Record<string, ArrayBuffer>>({});
  const [copyMsg, doCopy] = useCopyMsg();
  const [fmt, setFmt] = useState<"hex" | "base64">("hex");
  const [upper, setUpper] = useState(false);
  const [fileInfo, setFileInfo] = useState("");
  const [fileHash, setFileHash] = useState("");
  const [fileHashes, setFileHashes] = useState<Record<string, string>>({});
  const [dragOver, setDragOver] = useState(false);
  const [hmacKey, setHmacKey] = useState("");
  const [hmacAlgo, setHmacAlgo] = useState<"SHA-256" | "SHA-384" | "SHA-512">("SHA-256");
  const [hmacOut, setHmacOut] = useState("");
  const [identify, setIdentify] = useState("");
  const [text2, setText2] = useState("");
  const [hash2, setHash2] = useState("");
  const [batchOut, setBatchOut] = useState<{ line: string; hash: string }[]>([]);
  const [history, setHistory] = useLocal<{ text: string; hash: string }[]>("webos.hash.history.v1", []);
  const [histFilter, setHistFilter] = useState("");
  const expectNorm = expect.trim().toLowerCase();
  const display = (algo: string) => {
    const buf = rawBufs[algo];
    if (!buf) return "";
    if (fmt === "base64") return bufToB64(buf);
    const h = hashes[algo] || "";
    return upper ? h.toUpperCase() : h;
  };
  const matchedAlgo = expectNorm ? HASH_ALGOS.find((a) => display(a).toLowerCase() === expectNorm || (hashes[a] || "") === expectNorm) : undefined;
  useEffect(() => {
    let live = true;
    (async () => {
      const enc = new TextEncoder().encode(text);
      const out: Record<string, string> = {};
      const bufs: Record<string, ArrayBuffer> = {};
      for (const algo of HASH_ALGOS) {
        const buf = await crypto.subtle.digest(algo, enc);
        bufs[algo] = buf;
        out[algo] = bufToHex(buf);
      }
      if (live) { setHashes(out); setRawBufs(bufs); }
    })();
    return () => { live = false; };
  }, [text]);
  useEffect(() => {
    let live = true;
    (async () => {
      if (!text2) { setHash2(""); return; }
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text2));
      if (live) setHash2(bufToHex(buf));
    })();
    return () => { live = false; };
  }, [text2]);
  const stats = useMemo(() => ({
    chars: text.length,
    bytes: new TextEncoder().encode(text).length,
    lines: text === "" ? 0 : text.split("\n").length,
  }), [text]);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const buf = await f.arrayBuffer();
    const all: Record<string, string> = {};
    for (const algo of HASH_ALGOS) {
      all[algo] = bufToHex(await crypto.subtle.digest(algo, buf));
    }
    setFileHashes(all);
    setFileHash(all["SHA-256"]);
    setFileInfo(`${f.name} / ${f.size.toLocaleString()} B`);
  };
  const runHmac = async () => {
    if (!hmacKey) { setHmacOut(""); return; }
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(hmacKey), { name: "HMAC", hash: hmacAlgo }, false, ["sign"]);
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
    setHmacOut(bufToHex(sig));
  };
  // Identify a pasted hash value from its length / character set.
  const identifyResult = useMemo(() => {
    const v = identify.trim();
    if (!v) return "";
    const hexLens: Record<number, string> = { 32: "MD5", 40: "SHA-1", 56: "SHA-224", 64: "SHA-256", 96: "SHA-384", 128: "SHA-512" };
    if (/^[0-9a-fA-F]+$/.test(v)) {
      const name = hexLens[v.length];
      return name
        ? tr("Hex {len}文字 → {name} の可能性が高いです", { len: v.length, name })
        : tr("Hex文字列ですが、既知のハッシュ長（32/40/56/64/96/128文字）とは一致しません", {});
    }
    if (/^[A-Za-z0-9+/]+={0,2}$/.test(v) && v.length % 4 === 0) {
      try {
        const bytes = atob(v).length;
        const byBytes: Record<number, string> = { 16: "MD5", 20: "SHA-1", 32: "SHA-256", 48: "SHA-384", 64: "SHA-512" };
        const name = byBytes[bytes];
        return name
          ? tr("Base64（{bytes}バイト）→ {name} の可能性が高いです", { bytes, name })
          : tr("Base64形式ですが、既知のハッシュのバイト数とは一致しません", {});
      } catch { /* fall through */ }
    }
    return tr("ハッシュ値の形式を判定できませんでした", {});
  }, [identify]);
  const runBatch = async () => {
    const lines = text.split("\n").filter((l) => l.length > 0);
    const out: { line: string; hash: string }[] = [];
    for (const line of lines.slice(0, 200)) {
      const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(line));
      out.push({ line, hash: bufToHex(d) });
    }
    setBatchOut(out);
  };
  const allText = HASH_ALGOS.map((a) => `${a}: ${display(a)}`).join("\n");
  return (
    <div className={ROOT}>
      <AppHeader title={tr("ハッシュ生成（SHA）")} />
      <Section title={tr("入力テキスト")}>
        <textarea className={TA} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{tr("文字数")}: {stats.chars}</span>
          <span>{tr("バイト数（UTF-8）")}: {stats.bytes}</span>
          <span>{tr("行数")}: {stats.lines}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => setText("")}>{tr("入力をクリア")}</button>
          <button className={BTN2} onClick={() => { if (hashes["SHA-256"]) setHistory((p) => [{ text: text.slice(0, 80), hash: hashes["SHA-256"] }, ...p].slice(0, 20)); }}>{tr("履歴に保存")}</button>
        </div>
      </Section>
      <Section title={tr("表示形式")}>
        <div className="flex flex-wrap items-center gap-2">
          <button className={fmt === "hex" ? CHIP_ON : CHIP} onClick={() => setFmt("hex")}>Hex</button>
          <button className={fmt === "base64" ? CHIP_ON : CHIP} onClick={() => setFmt("base64")}>Base64</button>
          <label className="flex items-center gap-1 text-sm"><Switch checked={upper} onChange={(v) => setUpper(v)} disabled={fmt === "base64"} label={tr("大文字で表示")} />{tr("大文字で表示")}</label>
          <button className={BTN2} onClick={() => doCopy(allText)}>{tr("全結果をコピー")}</button>
          <button className={BTN2} onClick={() => downloadText("hashes.txt", allText)}>{tr("結果をダウンロード")}</button>
        </div>
        {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
        <div className="flex flex-col gap-2">
          {HASH_ALGOS.map((k) => (
            <div key={k} className="rounded-xl bg-slate-100 dark:bg-slate-900 p-2 ring-1 ring-slate-300 dark:ring-slate-700">
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{k}（{(rawBufs[k]?.byteLength ?? 0) * 8} bit）</span>
                <button className="text-sky-300" onClick={() => doCopy(display(k))}>{tr("コピー")}</button>
              </div>
              <div className="break-all font-mono text-xs">{display(k)}</div>
            </div>
          ))}
        </div>
      </Section>
      <Section title={tr("照合")}>
        <label className={LBL}>{tr("照合したいハッシュ値（任意）")}<input className={`${IN} font-mono`} value={expect} onChange={(e) => setExpect(e.target.value)} placeholder={tr("貼り付けると下の結果と自動で照合します")} /></label>
        {expectNorm && (matchedAlgo
          ? <div className="text-sm text-emerald-300"><LucideGlyph name="check" size={14} /> {matchedAlgo} {tr("のハッシュと一致しました")}</div>
          : <div className="text-sm text-rose-300">{<I18nText jp={"どのハッシュとも一致しません"} />}</div>)}
        <label className={LBL}>{tr("比較する別のテキスト")}<textarea className={`${TA} min-h-16`} value={text2} onChange={(e) => setText2(e.target.value)} /></label>
        {text2 && (hash2 && hashes["SHA-256"]
          ? <div className={`text-sm ${hash2 === hashes["SHA-256"] ? "text-emerald-300" : "text-rose-300"}`}>{hash2 === hashes["SHA-256"] ? tr("2つのテキストは同一です（SHA-256が一致）") : tr("2つのテキストは異なります")}</div>
          : null)}
      </Section>
      <Section title={tr("ファイルのハッシュ")}>
        <div
          className={`rounded-xl p-3 ring-1 ${dragOver ? "bg-sky-500/10 ring-sky-400" : "ring-slate-300 dark:ring-slate-700"}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); void onFile(e.dataTransfer.files?.[0]); }}
        >
          <input type="file" className="text-sm" onChange={(e) => void onFile(e.target.files?.[0])} />
          <p className={SUB}>{tr("ファイルをここにドラッグ＆ドロップしても計算できます。全アルゴリズムを同時に計算します。")}</p>
        </div>
        {fileInfo && <div className={SUB}>{fileInfo}</div>}
        {fileHash && (
          <div className="flex flex-col gap-2">
            {HASH_ALGOS.map((k) => (
              <div key={k} className="flex flex-wrap items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-slate-500 dark:text-slate-400">{k}</span>
                <span className="min-w-0 flex-1 break-all font-mono text-xs">{fileHashes[k] ?? ""}</span>
                <button className={BTN2} onClick={() => doCopy(fileHashes[k] ?? "")}>{tr("コピー")}</button>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title={tr("HMAC（鍵付きハッシュ）")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={`${LBL} flex-1`}>{tr("秘密鍵")}<input className={IN} value={hmacKey} onChange={(e) => setHmacKey(e.target.value)} /></label>
          <label className={LBL}>{tr("アルゴリズム")}
            <select className={SEL} value={hmacAlgo} onChange={(e) => setHmacAlgo(e.target.value as "SHA-256" | "SHA-384" | "SHA-512")}>
              <option value="SHA-256">SHA-256</option>
              <option value="SHA-384">SHA-384</option>
              <option value="SHA-512">SHA-512</option>
            </select>
          </label>
          <button className={BTN} onClick={() => void runHmac()}>{tr("HMACを計算")}</button>
        </div>
        {hmacOut && <div className="break-all font-mono text-xs">HMAC-{hmacAlgo}: {hmacOut}</div>}
      </Section>
      <Section title={tr("ハッシュ値の判定")}>
        <label className={LBL}>{tr("判定したいハッシュ値")}<input className={`${IN} font-mono`} value={identify} onChange={(e) => setIdentify(e.target.value)} placeholder={tr("貼り付けると長さと形式から推定します")} /></label>
        {identifyResult && <div className="text-sm text-sky-300">{identifyResult}</div>}
      </Section>
      <Section title={tr("行ごとに一括計算")}>
        <p className={SUB}>{tr("入力テキストの各行を個別にSHA-256で計算します（最大200行）。")}</p>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => void runBatch()}>{tr("一括計算する")}</button>
          {batchOut.length > 0 && <button className={BTN2} onClick={() => doCopy(batchOut.map((b) => `${b.hash}  ${b.line}`).join("\n"))}>{tr("一括結果をコピー")}</button>}
        </div>
        <div className="flex flex-col gap-1">
          {batchOut.map((b, i) => (
            <div key={i} className="rounded-lg bg-slate-100 dark:bg-slate-900 p-2 ring-1 ring-slate-300 dark:ring-slate-700">
              <div className="truncate text-xs text-slate-600 dark:text-slate-300">{b.line}</div>
              <div className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">{b.hash}</div>
            </div>
          ))}
        </div>
      </Section>
      {history.length > 0 && (
        <Section title={tr("履歴")}>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${IN} flex-1`} value={histFilter} onChange={(e) => setHistFilter(e.target.value)} placeholder={tr("一覧を検索")} />
            {histFilter && <span className="text-xs text-slate-600 dark:text-slate-300">{tr("{n}件見つかりました", { n: history.filter((hst) => !histFilter || hst.text.toLowerCase().includes(histFilter.toLowerCase()) || hst.hash.toLowerCase().includes(histFilter.toLowerCase())).length })}</span>}
          </div>
          <div className="flex flex-col gap-1">
            {history.map((hst, i) => ({ hst, i })).filter(({ hst }) => !histFilter || hst.text.toLowerCase().includes(histFilter.toLowerCase()) || hst.hash.toLowerCase().includes(histFilter.toLowerCase())).map(({ hst, i }) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 p-2 ring-1 ring-slate-300 dark:ring-slate-700">
                <button className="flex-1 truncate text-left text-xs text-sky-300" onClick={() => setText(hst.text)}>{hst.text || tr("（空）")}</button>
                <span className="max-w-40 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{hst.hash}</span>
                <button className="text-xs text-sky-300" onClick={() => doCopy(hst.hash)}>{tr("コピー")}</button>
                <button className="text-xs text-rose-300" onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}>{tr("削除")}</button>
              </div>
            ))}
          </div>
          <button className={BTN2} onClick={() => setHistory([])}>{tr("履歴をすべて削除")}</button>
        </Section>
      )}
    </div>
  );
}

/* ---------------- UUID生成 ---------------- */
function uuidV7(): string {
  const ms = Date.now();
  const timeHex = ms.toString(16).padStart(12, "0").slice(-12);
  const rnd = new Uint8Array(10);
  crypto.getRandomValues(rnd);
  const hex = [...rnd].map((b) => b.toString(16).padStart(2, "0")).join("");
  const variant = "89ab"[rnd[0] % 4];
  const raw = `${timeHex}7${hex.slice(0, 3)}${variant}${hex.slice(3, 6)}${hex.slice(6, 18)}`;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20, 32)}`;
}
let v1LastMs = 0;
let v1Seq = 0;
function uuidV1(): string {
  const GREG_OFFSET_MS = 12219292800000; // 1582-10-15 .. 1970-01-01
  let ms = Date.now();
  if (ms <= v1LastMs) {
    v1Seq = (v1Seq + 1) & 0x3fff;
    ms = v1Seq === 0 ? v1LastMs + 1 : v1LastMs;
  } else {
    v1Seq = Math.floor(Math.random() * 0x3fff);
  }
  v1LastMs = ms;
  const ts = (BigInt(ms) + BigInt(GREG_OFFSET_MS)) * 10000n; // 100ns units
  const low = Number(ts & 0xffffffffn).toString(16).padStart(8, "0");
  const mid = Number((ts >> 32n) & 0xffffn).toString(16).padStart(4, "0");
  const hi = (0x1000 | Number((ts >> 48n) & 0x0fffn)).toString(16).padStart(4, "0");
  const clock = ((0x80 | ((v1Seq >> 8) & 0x3f)) << 8 | (v1Seq & 0xff)).toString(16).padStart(4, "0");
  const rnd = new Uint8Array(6);
  crypto.getRandomValues(rnd);
  rnd[0] |= 0x01; // multicast bit: randomly generated node id
  const node = [...rnd].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${low}-${mid}-${hi}-${clock}-${node}`;
}
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export function UuidApp() {
  const [form, setForm] = useLocal("webos.uuid.v1", { count: "5", upper: false, noHyphen: false });
  const { count, upper, noHyphen } = form;
  const setCount = (v: string) => setForm((p) => ({ ...p, count: v }));
  const [list, setList] = useState<string[]>([]);
  const [copyMsg, doCopy] = useCopyMsg();
  const [version, setVersion] = useState<"v1" | "v4" | "v7">("v4");
  const [bulk, setBulk] = useState("");
  const [braces, setBraces] = useState(false);
  const [filter, setFilter] = useState("");
  const [favs, setFavs] = useLocal<string[]>("webos.uuid.favs.v1", []);
  const [history, setHistory] = useLocal<string[][]>("webos.uuid.history.v1", []);
  const [check, setCheck] = useState("");
  const applyFmt = (u: string) => {
    let s = u;
    if (upper) s = s.toUpperCase();
    if (noHyphen) s = s.replace(/-/g, "");
    if (braces) s = `{${s}}`;
    return s;
  };
  const gen = () => {
    const n = Math.max(1, Math.min(100, parseInt(count) || 1));
    const made = Array.from({ length: n }, () => applyFmt(version === "v7" ? uuidV7() : version === "v1" ? uuidV1() : crypto.randomUUID()));
    setList(made);
    setHistory((p) => [made, ...p].slice(0, 10));
  };
  const shown = list.filter((u) => !filter || u.toLowerCase().includes(filter.toLowerCase()));
  const uniqueCount = new Set(list.map((u) => u.toLowerCase())).size;
  const checkInfo = useMemo(() => {
    const v = check.trim().replace(/^\{|\}$/g, "");
    if (!v) return null;
    if (!UUID_RE.test(v)) return { ok: false as const };
    const ver = parseInt(v[14], 16);
    const variantCh = v[19].toLowerCase();
    const variant = "89ab".includes(variantCh) ? "RFC 4122" : tr("その他");
    let timeText = "";
    if (ver === 7) {
      const ms = parseInt(v.replace(/-/g, "").slice(0, 12), 16);
      timeText = new Date(ms).toLocaleString();
    } else if (ver === 1) {
      const hex = v.replace(/-/g, "");
      const ts = (BigInt(parseInt(hex.slice(12, 16), 16) & 0x0fff) << 48n) | (BigInt(parseInt(hex.slice(8, 12), 16)) << 32n) | BigInt(parseInt(hex.slice(0, 8), 16));
      const ms = Number(ts / 10000n) - 12219292800000;
      if (ms > 0 && ms < 4102444800000) timeText = new Date(ms).toLocaleString();
    }
    return { ok: true as const, ver, variant, timeText, hex: v.replace(/-/g, "") };
  }, [check]);
  const bulkLines = useMemo(() => bulk.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 200), [bulk]);
  const bulkValid = bulkLines.filter((l) => UUID_RE.test(l.replace(/^\{|\}$/g, "")));
  const bulkBadLines = bulkLines.map((l, i) => ({ l, i })).filter(({ l }) => !UUID_RE.test(l.replace(/^\{|\}$/g, ""))).map(({ i }) => i + 1);
  return (
    <div className={ROOT}>
      <AppHeader title={tr("UUID生成")} />
      <Section title={tr("生成設定")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("個数")}<input className={IN} type="number" value={count} onChange={(e) => setCount(e.target.value)} /></label>
          <div className="flex gap-1">
            <button className={version === "v1" ? CHIP_ON : CHIP} onClick={() => setVersion("v1")}>v1（{tr("時刻ベース")}）</button>
            <button className={version === "v4" ? CHIP_ON : CHIP} onClick={() => setVersion("v4")}>v4（{tr("ランダム")}）</button>
            <button className={version === "v7" ? CHIP_ON : CHIP} onClick={() => setVersion("v7")}>v7（{tr("時刻順")}）</button>
          </div>
          <label className="flex items-center gap-1 text-sm"><Switch checked={upper} onChange={(v) => setForm((p) => ({ ...p, upper: v }))} label={tr("大文字")} />{tr("大文字")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={noHyphen} onChange={(v) => setForm((p) => ({ ...p, noHyphen: v }))} label={tr("ハイフンなし")} />{tr("ハイフンなし")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={braces} onChange={(v) => setBraces(v)} label={"{ }"} />{"{ }"}</label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={gen}>{tr("生成")}</button>
          <button className={BTN2} onClick={() => doCopy(list.join("\n"))}>{tr("全部コピー")}</button>
          <button className={BTN2} onClick={() => doCopy(JSON.stringify(list, null, 2))}>{tr("JSONでコピー")}</button>
          <button className={BTN2} disabled={list.length === 0} onClick={() => downloadText("uuids.txt", list.join("\n"))}>{tr("ファイルに保存")}</button>
          <button className={BTN2} disabled={list.length === 0} onClick={() => downloadText("uuids.csv", "index,uuid\n" + list.map((u, i) => `${i + 1},${u}`).join("\n"))}>{tr("CSVで保存")}</button>
        </div>
        {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
      </Section>
      {list.length > 0 && (
        <Section title={tr("生成結果")}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{tr("合計")}: {list.length}</span>
            <span>{tr("重複なし")}: {uniqueCount}</span>
            <span>{list.length === uniqueCount ? tr("重複はありません") : tr("重複があります")}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input className={`${IN} flex-1`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tr("一覧を検索")} />
            <button className={BTN2} onClick={() => setList((p) => [...p].sort())}>{tr("昇順に並べ替え")}</button>
            <button className={BTN2} onClick={() => setList((p) => [...p].sort().reverse())}>{tr("降順に並べ替え")}</button>
            <button className={BTN2} onClick={() => setList((p) => { const a = [...p]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; })}>{tr("シャッフル")}</button>
          </div>
          <div className="flex flex-col gap-1">
            {shown.map((u, i) => (
              <div key={`${u}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 font-mono text-sm ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="break-all">{u}</span>
                <span className="flex shrink-0 gap-2">
                  <button className="text-xs text-amber-300" onClick={() => setFavs((p) => p.includes(u) ? p.filter((x) => x !== u) : [u, ...p])}>{<LucideGlyph name="star" size={14} color={(favs.includes(u)) ? "#f59e0b" : "#cbd5e1"} />}</button>
                  <button className="text-xs text-sky-300" onClick={() => doCopy(u)}>{tr("コピー")}</button>
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}
      {list.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("まだ生成していません。「生成」を押してください。")}</p>}
      {favs.length > 0 && (
        <Section title={tr("お気に入り")}>
          <div className="flex flex-col gap-1">
            {favs.map((u) => (
              <div key={u} className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 font-mono text-xs ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="break-all">{u}</span>
                <span className="flex shrink-0 gap-2">
                  <button className="text-xs text-sky-300" onClick={() => doCopy(u)}>{tr("コピー")}</button>
                  <button className="text-xs text-rose-300" onClick={() => setFavs((p) => p.filter((x) => x !== u))}>{tr("削除")}</button>
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => doCopy(favs.join("\n"))}>{tr("全部コピー")}</button>
          </div>
        </Section>
      )}
      <Section title={tr("UUIDを検証・解析")}>
        <input className={`${IN} font-mono`} value={check} onChange={(e) => setCheck(e.target.value)} placeholder={tr("UUIDを貼り付け")} />
        {checkInfo && !checkInfo.ok && <div className="text-sm text-rose-300">{tr("有効なUUIDではありません")}</div>}
        {checkInfo?.ok && (
          <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
            <div className="text-emerald-300">{tr("有効なUUIDです")}</div>
            <div>{tr("バージョン")}: {checkInfo.ver}</div>
            <div>{tr("バリアント")}: {checkInfo.variant}</div>
            <div className="break-all font-mono text-xs">{tr("ハイフンなし")}: {checkInfo.hex}</div>
            {checkInfo.timeText && <div>{checkInfo.ver === 1 ? tr("生成時刻（v1）") : tr("生成時刻（v7）")}: {checkInfo.timeText}</div>}
          </div>
        )}
      </Section>
      <Section title={tr("まとめて検証")}>
        <textarea className={`${TA} min-h-20 font-mono`} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={tr("1行に1つずつ貼り付け（最大200件）")} />
        {bulkLines.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{tr("合計")}: {bulkLines.length}</span>
              <span>{tr("有効")}: {bulkValid.length}</span>
              <span>{tr("無効")}: {bulkLines.length - bulkValid.length}</span>
              {bulkBadLines.length > 0 && <span className="text-rose-300">{tr("無効な行")}: {bulkBadLines.join(", ")}</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={BTN2} disabled={bulkValid.length === 0} onClick={() => doCopy(bulkValid.join("\n"))}>{tr("有効なものだけコピー")}</button>
              <button className={BTN2} onClick={() => setBulk("")}>{tr("クリア")}</button>
            </div>
          </div>
        )}
      </Section>
      {history.length > 0 && (
        <Section title={tr("生成履歴")}>
          <div className="flex flex-col gap-1">
            {history.map((hst, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <button className="flex-1 text-left text-xs text-sky-300" onClick={() => setList(hst)}>{tr("{n}件のセット", { n: hst.length })}</button>
                <span className="max-w-48 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{hst[0]}</span>
                <button className="shrink-0 text-xs text-sky-300" onClick={() => doCopy(hst.join("\n"))}>{tr("コピー")}</button>
                <button className="shrink-0 text-xs text-rose-300" onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}>{tr("削除")}</button>
              </div>
            ))}
          </div>
          <p className={SUB}>{tr("履歴のセットを押すと、そのときの生成結果を復元します。")}</p>
          <button className={BTN2} onClick={() => setHistory([])}>{tr("履歴をすべて削除")}</button>
        </Section>
      )}
    </div>
  );
}

/* ---------------- パスワード強度 ---------------- */
const COMMON_PWS = ["password", "123456", "123456789", "qwerty", "abc123", "password1", "111111", "123123", "admin", "letmein", "welcome", "monkey", "dragon", "football", "iloveyou", "sunshine", "master", "shadow", "superman", "michael", "ninja", "mustang", "charlie", "jordan", "taylor", "computer", "michelle", "jessica", "pepper", "1234567", "12345678", "12345", "1234", "000000", "baseball", "trustno1", "starwars", "pokemon", "tokyo123"];
const PHRASE_WORDS = ["apple", "river", "mountain", "coffee", "planet", "garden", "window", "silver", "bridge", "ocean", "forest", "candle", "rocket", "piano", "cloud", "tiger", "melon", "harbor", "velvet", "sunset", "meadow", "copper", "breeze", "island", "lantern", "marble", "orchard", "pebble", "quartz", "ribbon", "saddle", "timber", "umbrella", "violet", "walnut", "yellow", "zephyr", "anchor", "beacon", "cactus", "dolphin", "ember", "falcon", "glacier", "hazel", "ivory", "jungle", "koala", "lemon"];
interface PwScore { bits: number; labelKey: string; counts: { lower: number; upper: number; digit: number; symbol: number; other: number }; issues: string[]; common: boolean }
function scorePw(pw: string): PwScore {
  let pool = 0;
  const counts = { lower: 0, upper: 0, digit: 0, symbol: 0, other: 0 };
  for (const ch of pw) {
    if (/[a-z]/.test(ch)) counts.lower++;
    else if (/[A-Z]/.test(ch)) counts.upper++;
    else if (/[0-9]/.test(ch)) counts.digit++;
    else if (/[^a-zA-Z0-9\s]/.test(ch)) counts.symbol++;
    else counts.other++;
  }
  if (counts.lower) pool += 26;
  if (counts.upper) pool += 26;
  if (counts.digit) pool += 10;
  if (counts.symbol) pool += 33;
  if (counts.other) pool += 10;
  let bits = pool ? pw.length * Math.log2(pool) : 0;
  const issues: string[] = [];
  if (/(.)\1{2,}/.test(pw)) { bits -= 10; issues.push("repeat"); }
  // ascending / descending runs of length >= 4
  let run = 1; let hasSeq = false;
  for (let i = 1; i < pw.length; i++) {
    const d = pw.charCodeAt(i) - pw.charCodeAt(i - 1);
    if (d === 1 || d === -1) { run++; if (run >= 4) hasSeq = true; } else run = 1;
  }
  if (hasSeq) { bits -= 12; issues.push("sequence"); }
  if (/qwerty|asdf|zxcv|123|abc/i.test(pw)) { bits -= 8; if (!issues.includes("sequence")) issues.push("keyboard"); }
  if (/(19|20)\d{2}/.test(pw) || /(^|[^0-9])(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])([^0-9]|$)/.test(pw) || /(^|[^0-9])(0[1-9]|[12][0-9]|3[01])(0[1-9]|1[0-2])([^0-9]|$)/.test(pw)) { bits -= 8; issues.push("date"); }
  const common = COMMON_PWS.includes(pw.toLowerCase());
  if (common) bits = Math.min(bits, 8);
  bits = Math.max(0, bits);
  const labelKey = bits < 28 ? "弱い" : bits < 45 ? "普通" : bits < 65 ? "強い" : bits < 90 ? "とても強い" : "最強クラス";
  return { bits: Math.round(bits), labelKey, counts, issues, common };
}
function randFrom(set: string): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return set[a[0] % set.length];
}
export function PwCheckApp() {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(true);
  const [genLen, setGenLen] = useState("16");
  const [genOpts, setGenOpts] = useState({ upper: true, digit: true, symbol: true });
  const [generated, setGenerated] = useState("");
  const [phrase, setPhrase] = useState("");
  const [batch, setBatch] = useState("");
  const [speed, setSpeed] = useState("1e10");
  const [targetBits, setTargetBits] = useState("80");
  const [batchSort, setBatchSort] = useState<"input" | "asc" | "desc">("input");
  const [scoreLog, setScoreLog] = useLocal<{ at: string; len: number; bits: number }[]>("webos.pwcheck.log.v1", []);
  const [phraseText, setPhraseText] = useState("");
  const [vocab, setVocab] = useState("7776");
  const [copyMsg, doCopy] = useCopyMsg();
  const r = useMemo(() => {
    if (!pw) return null;
    const s = scorePw(pw);
    const tips: string[] = [];
    if (pw.length < 12) tips.push(tr("12文字以上にすると大きく強くなります"));
    if (!/[A-Z]/.test(pw)) tips.push(tr("大文字を混ぜる"));
    if (!/[a-z]/.test(pw)) tips.push(tr("小文字を混ぜる"));
    if (!/[0-9]/.test(pw)) tips.push(tr("数字を混ぜる"));
    if (!/[^a-zA-Z0-9]/.test(pw)) tips.push(tr("記号（!@# 等）を混ぜる"));
    if (/(.)\1{2,}/.test(pw)) tips.push(tr("同じ文字の繰り返しは避ける"));
    if (/123|abc|qwerty|password/i.test(pw)) tips.push(tr("よくある並び・単語は避ける"));
    if (/(19|20)\d{2}/.test(pw)) tips.push(tr("生年や記念日などの年は避ける"));
    return { ...s, tips };
  }, [pw]);
  const years = r ? Math.pow(2, r.bits) / (parseFloat(speed) || 1e10) / 31557600 : 0;
  const neededLen = useMemo(() => {
    if (!pw) return null;
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
    if (!pool) return null;
    const target = Math.max(1, parseInt(targetBits) || 80);
    return Math.max(pw.length, Math.ceil(target / Math.log2(pool)));
  }, [pw, targetBits]);
  const batchResults = useMemo(() => batch.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 50).map((l) => ({ len: l.length, s: scorePw(l) })), [batch]);
  const batchShown = useMemo(() => {
    if (batchSort === "input") return batchResults;
    const sorted = [...batchResults].sort((a, b) => a.s.bits - b.s.bits);
    return batchSort === "asc" ? sorted : sorted.reverse();
  }, [batchResults, batchSort]);
  const batchSummary = useMemo(() => {
    if (batchResults.length === 0) return null;
    const bits = batchResults.map((b) => b.s.bits);
    return {
      count: batchResults.length,
      avg: Math.round(bits.reduce((a, b) => a + b, 0) / bits.length),
      min: Math.min(...bits),
      max: Math.max(...bits),
      common: batchResults.filter((b) => b.s.common).length,
    };
  }, [batchResults]);
  const phraseInfo = useMemo(() => {
    const words = phraseText.trim().split(/[\s\-_]+/).filter(Boolean);
    if (words.length === 0) return null;
    const bits = Math.round(words.length * Math.log2(parseInt(vocab) || 7776));
    const labelKey = bits < 28 ? "弱い" : bits < 45 ? "普通" : bits < 65 ? "強い" : bits < 90 ? "とても強い" : "最強クラス";
    return { count: words.length, bits, labelKey };
  }, [phraseText, vocab]);
  const batchLabelCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of batchResults) m.set(b.s.labelKey, (m.get(b.s.labelKey) ?? 0) + 1);
    return [...m.entries()];
  }, [batchResults]);
  const generate = () => {
    let set = "abcdefghijkmnpqrstuvwxyz";
    if (genOpts.upper) set += "ABCDEFGHJKLMNPQRSTUVWXYZ";
    if (genOpts.digit) set += "23456789";
    if (genOpts.symbol) set += "!@#$%^&*";
    const len = Math.max(4, Math.min(64, parseInt(genLen) || 16));
    let out = "";
    for (let i = 0; i < len; i++) out += randFrom(set);
    setGenerated(out);
  };
  const genPhrase = () => {
    const words: string[] = [];
    for (let i = 0; i < 4; i++) { const a = new Uint32Array(1); crypto.getRandomValues(a); words.push(PHRASE_WORDS[a[0] % PHRASE_WORDS.length]); }
    const num = Math.floor(Math.random() * 90 + 10);
    setPhrase(`${words.join("-")}-${num}`);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("パスワード強度チェック")} />
      <Section title={tr("チェックする")}>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} min-w-0 flex-1 font-mono`} type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} placeholder={tr("チェックしたいパスワード（送信されません）")} />
          <button className={BTN2} onClick={() => setShow((s) => !s)}>{show ? tr("隠す") : tr("表示する")}</button>
          {pw && <button className={BTN2} onClick={() => { if (r) setScoreLog((p) => [{ at: new Date().toLocaleString(), len: pw.length, bits: r.bits }, ...p].slice(0, 20)); }}>{tr("結果を記録")}</button>}
        </div>
        {!r && <p className="text-sm text-slate-500 dark:text-slate-400">{tr("パスワードを入力すると強度が表示されます。")}</p>}
        {r && (
          <div className="flex flex-col gap-2">
            <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-900 ring-1 ring-slate-300 dark:ring-slate-700"><div className={`h-full ${r.bits < 28 ? "bg-rose-500" : r.bits < 45 ? "bg-amber-500" : r.bits < 65 ? "bg-lime-500" : "bg-emerald-400"}`} style={{ width: `${Math.min(100, r.bits)}%` }} /></div>
            <div className="text-lg">{tr("強度：")}<b>{tr(r.labelKey)}</b>{tr("（実効エントロピー 約")}{r.bits} bit）</div>
            {r.common && <div className="rounded-xl bg-rose-950 p-2 text-sm text-rose-300 ring-1 ring-rose-800">{<I18nText jp={"よく使われるパスワードと一致しました。すぐに変更をおすすめします。"} />}</div>}
            <div className="grid grid-cols-2 gap-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-5">
              <span>{tr("小文字")}: {r.counts.lower}</span>
              <span>{tr("大文字")}: {r.counts.upper}</span>
              <span>{tr("数字")}: {r.counts.digit}</span>
              <span>{tr("記号")}: {r.counts.symbol}</span>
              <span>{tr("その他")}: {r.counts.other}</span>
            </div>
            {r.issues.length > 0 && (
              <div className="text-sm text-amber-300">
                {r.issues.includes("repeat") && <div>{tr("検出：同じ文字の繰り返しがあります")}</div>}
                {r.issues.includes("sequence") && <div>{tr("検出：連続した並び（abcd / 1234 など）があります")}</div>}
                {r.issues.includes("keyboard") && <div>{tr("検出：キーボードの並びや定番の文字列を含みます")}</div>}
                {r.issues.includes("date") && <div>{tr("検出：年や日付らしい並びを含みます")}</div>}
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className={LBL}>{tr("攻撃速度の想定")}
                <select className={SEL} value={speed} onChange={(e) => setSpeed(e.target.value)}>
                  <option value="1e3">{tr("オンライン試行（毎秒1,000回）")}</option>
                  <option value="1e8">{tr("漏えい後の高速試行（毎秒1億回）")}</option>
                  <option value="1e10">{tr("総当たり（毎秒100億回）")}</option>
                  <option value="1e12">{tr("大規模攻撃（毎秒1兆回）")}</option>
                </select>
              </label>
              <div className="text-sm text-slate-500 dark:text-slate-400">{tr("解読目安：")}{years < 1 ? tr("1年未満") : years > 1e15 ? tr("事実上不可能") : tr("約 {years} 年", { "years": years.toExponential(1) })}</div>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className={LBL}>{tr("目標エントロピー（bit）")}<input className={IN} type="number" value={targetBits} onChange={(e) => setTargetBits(e.target.value)} /></label>
              {neededLen !== null && <div className="text-sm text-slate-600 dark:text-slate-300">{tr("今の文字種のままなら約 {n} 文字で目標に届きます", { n: neededLen })}</div>}
            </div>
            {r.tips.length > 0 && (
              <div className="text-sm">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{tr("もっと強くするには")}</div>
                <ul className="list-inside list-disc text-slate-600 dark:text-slate-300">
                  {r.tips.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
        <p className="text-xs text-slate-500">{tr("入力はこの端末内でのみ処理され、どこにも送信されません。")}</p>
      </Section>
      <Section title={tr("パスワードを生成")}>
        <div className="flex flex-wrap items-end gap-2">
          <label className={LBL}>{tr("文字数")}<input className={IN} type="number" value={genLen} onChange={(e) => setGenLen(e.target.value)} /></label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={genOpts.upper} onChange={(v) => setGenOpts((p) => ({ ...p, upper: v }))} label={tr("大文字")} />{tr("大文字")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={genOpts.digit} onChange={(v) => setGenOpts((p) => ({ ...p, digit: v }))} label={tr("数字")} />{tr("数字")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={genOpts.symbol} onChange={(v) => setGenOpts((p) => ({ ...p, symbol: v }))} label={tr("記号")} />{tr("記号")}</label>
          <button className={BTN} onClick={generate}>{tr("生成")}</button>
        </div>
        {generated && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1 break-all rounded-lg bg-slate-100 dark:bg-slate-900 p-2 font-mono text-sm ring-1 ring-slate-300 dark:ring-slate-700">{generated}</span>
            <button className={BTN2} onClick={() => doCopy(generated)}>{tr("コピー")}</button>
            <button className={BTN2} onClick={() => setPw(generated)}>{tr("チェック欄に入れる")}</button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={genPhrase}>{tr("覚えやすいパスフレーズを作る")}</button>
          {phrase && <span className="break-all font-mono text-sm text-slate-200">{phrase}</span>}
          {phrase && <button className={BTN2} onClick={() => doCopy(phrase)}>{tr("コピー")}</button>}
        </div>
        {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
      </Section>
      <Section title={tr("まとめてチェック")}>
        <textarea className={`${TA} min-h-20`} value={batch} onChange={(e) => setBatch(e.target.value)} placeholder={tr("1行に1つずつ入力（最大50件）")} />
        {batchSummary && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{tr("合計")}: {batchSummary.count}</span>
              <span>{batchSummary.avg} bit</span>
              <span>{batchSummary.min}–{batchSummary.max} bit</span>
              <span>{tr("定番パスワード")}: {batchSummary.common}</span>
            </div>
            {batchLabelCounts.length > 0 && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                {batchLabelCounts.map(([k, n]) => <span key={k}>{tr(k)}: {n}</span>)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button className={batchSort === "asc" ? CHIP_ON : CHIP} onClick={() => setBatchSort("asc")}>{tr("昇順に並べ替え")}</button>
              <button className={batchSort === "desc" ? CHIP_ON : CHIP} onClick={() => setBatchSort("desc")}>{tr("降順に並べ替え")}</button>
              <button className={BTN2} onClick={() => doCopy(batchShown.map((b) => `${b.len} / ${b.s.bits} bit / ${tr(b.s.labelKey)}${b.s.common ? ` / ${tr("定番パスワード")}` : ""}`).join("\n"))}>{tr("一括結果をコピー")}</button>
              <button className={BTN2} onClick={() => doCopy("length,bits,label,common\n" + batchShown.map((b) => `${b.len},${b.s.bits},${tr(b.s.labelKey)},${b.s.common ? 1 : 0}`).join("\n"))}>{tr("CSVでコピー")}</button>
            </div>
            {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
          </div>
        )}
        <div className="flex flex-col gap-1">
          {batchShown.map((b, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 text-xs ring-1 ring-slate-300 dark:ring-slate-700">
              <span className="h-2 w-16 overflow-hidden rounded-full bg-slate-700"><span className={`block h-full ${b.s.bits < 28 ? "bg-rose-500" : b.s.bits < 45 ? "bg-amber-500" : b.s.bits < 65 ? "bg-lime-500" : "bg-emerald-400"}`} style={{ width: `${Math.min(100, b.s.bits)}%` }} /></span>
              <span>{tr("{n}文字", { n: b.len })}</span>
              <span>{tr(b.s.labelKey)}</span>
              <span className="text-slate-500 dark:text-slate-400">{b.s.bits} bit</span>
              {b.s.common && <span className="text-rose-300">{tr("定番パスワード")}</span>}
            </div>
          ))}
        </div>
        <p className={SUB}>{tr("入力したパスワード自体は保存されません。結果の記録には長さとスコアだけが残ります。")}</p>
      </Section>
      <Section title={tr("パスフレーズの強さ")}>
        <div className="flex flex-wrap items-end gap-2">
          <input className={`${IN} min-w-0 flex-1 font-mono`} value={phraseText} onChange={(e) => setPhraseText(e.target.value)} placeholder={tr("単語を - や空白でつないだフレーズ")} />
          <label className={LBL}>{tr("語彙数の想定")}
            <select className={SEL} value={vocab} onChange={(e) => setVocab(e.target.value)}>
              <option value="1000">{tr("よく使う単語（1,000語）")}</option>
              <option value="7776">{tr("サイコロ式単語リスト（7,776語）")}</option>
              <option value="10000">{tr("一般的な単語（10,000語）")}</option>
              <option value="50000">{tr("幅広い単語（50,000語）")}</option>
            </select>
          </label>
        </div>
        {phraseInfo && (
          <div className="flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300">
            <div>{tr("単語数")}: {phraseInfo.count} ／ {tr("推定エントロピー")}: {tr("約")} {phraseInfo.bits} bit ／ {tr("強度：")}<b>{tr(phraseInfo.labelKey)}</b></div>
            <p className={SUB}>{tr("単語がランダムに選ばれている前提の目安です。意味のつながる文や引用は弱くなります。")}</p>
          </div>
        )}
      </Section>
      {scoreLog.length > 0 && (
        <Section title={tr("チェック記録（長さとスコアのみ）")}>
          <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-300">
            {scoreLog.map((s, i) => <div key={i}>{s.at} ／ {tr("{n}文字", { n: s.len })} ／ {s.bits} bit</div>)}
          </div>
          <button className={BTN2} onClick={() => setScoreLog([])}>{tr("記録をすべて削除")}</button>
        </Section>
      )}
    </div>
  );
}

/* ---------------- HTMLプレビュー ---------------- */
/**
 * HTML preview: code auto-saves (localStorage), sample snippets,
 * preview-only large mode. B02: format/minify, import/export, stats,
 * DOM analysis, device widths, snapshots, find.
 * NOTE: sample names are i18n keys translated at render time; sample
 * code is content (not UI text) and stays as-is. (Previously tr() was
 * called at module scope, which pinned the language — fixed in B02.)
 */
const HTML_SAMPLES: { nameKey: string; code: string }[] = [
  { nameKey: "自己紹介カード", code: "<div style=\"font-family:sans-serif;max-width:320px;margin:24px auto;padding:20px;border-radius:16px;background:linear-gradient(135deg,#38bdf8,#a78bfa);color:#fff\">\n  <h2 style=\"margin:0 0 8px\">こんにちは！</h2>\n  <p style=\"margin:0\">これはサンプルのカードです。色や文字を変えて遊んでみよう。</p>\n</div>" },
  { nameKey: "テーブル", code: "<table style=\"border-collapse:collapse;font-family:sans-serif;margin:16px\">\n  <tr><th style=\"border:1px solid #999;padding:6px 12px;background:#e0f2fe\">名前</th><th style=\"border:1px solid #999;padding:6px 12px;background:#e0f2fe\">点数</th></tr>\n  <tr><td style=\"border:1px solid #999;padding:6px 12px\">算数</td><td style=\"border:1px solid #999;padding:6px 12px\">105</td></tr>\n  <tr><td style=\"border:1px solid #999;padding:6px 12px\">国語</td><td style=\"border:1px solid #999;padding:6px 12px\">90</td></tr>\n</table>" },
  { nameKey: "カウンター", code: "<div style=\"font-family:sans-serif;text-align:center;margin-top:40px\">\n  <div id=\"n\" style=\"font-size:48px;font-weight:bold\">0</div>\n  <button onclick=\"document.getElementById('n').textContent = Number(document.getElementById('n').textContent) + 1\">+1 する</button>\n</div>" },
];
function formatHtml(src: string): string {
  const voidTags = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
  let depth = 0;
  const lines = src.replace(/>\s+</g, "><").replace(/></g, ">\n<").split("\n");
  return lines.map((raw) => {
    const line = raw.trim();
    if (!line) return "";
    if (/^<\//.test(line)) depth = Math.max(0, depth - 1);
    const out = "  ".repeat(depth) + line;
    const m = line.match(/^<([a-zA-Z0-9]+)/);
    if (m && !voidTags.test(m[1]) && !/\/>$/.test(line) && !/^<[^>]+>.*<\/[^>]+>$/.test(line)) depth++;
    return out;
  }).filter(Boolean).join("\n");
}
export function HtmlPreviewApp() {
  const [code, setCode] = useLocal("webos.htmlpreview.code.v1", "<h1 style='color:#38bdf8'>Hello!</h1>\n<p>ここにHTMLを書くと右に表示されます。</p>\n<button onclick=\"alert('動いた！')\">押してみる</button>");
  const [full, setFull] = useState(false);
  const [auto, setAuto] = useState(true);
  const [applied, setApplied] = useState(code);
  const [device, setDevice] = useState<"full" | "phone" | "tablet">("full");
  const [darkBg, setDarkBg] = useState(false);
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [lint, setLint] = useState<string[] | null>(null);
  const [analysis, setAnalysis] = useState<{ tags: number; links: number; images: number; scripts: number; textLen: number } | null>(null);
  const [snaps, setSnaps] = useLocal<{ name: string; code: string }[]>("webos.htmlpreview.snaps.v1", []);
  const [copyMsg, doCopy] = useCopyMsg();
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (auto) setApplied(code); }, [code, auto]);
  const stats = useMemo(() => ({
    chars: code.length,
    lines: code === "" ? 0 : code.split("\n").length,
    tags: (code.match(/<[a-zA-Z][^>]*>/g) || []).length,
  }), [code]);
  const findCount = find ? code.split(find).length - 1 : 0;
  const analyze = () => {
    const doc = new DOMParser().parseFromString(code, "text/html");
    setAnalysis({
      tags: doc.querySelectorAll("*").length,
      links: doc.querySelectorAll("a").length,
      images: doc.querySelectorAll("img").length,
      scripts: doc.querySelectorAll("script").length,
      textLen: (doc.body?.textContent || "").trim().length,
    });
  };
  const runLint = () => {
    const issues: string[] = [];
    const doc = new DOMParser().parseFromString(code, "text/html");
    const imgsNoAlt = Array.from(doc.querySelectorAll("img")).filter((im) => !im.getAttribute("alt")).length;
    if (imgsNoAlt > 0) issues.push(tr("alt属性のない画像が{n}件あります", { n: imgsNoAlt }));
    const deprecated = code.match(/<\s*(font|center|marquee|blink|frameset|frame)[\s>]/gi) || [];
    if (deprecated.length > 0) issues.push(tr("非推奨タグが{n}件あります（font / center等）", { n: deprecated.length }));
    const handlers = code.match(/\son[a-z]+\s*=/gi) || [];
    if (handlers.length > 0) issues.push(tr("インラインイベント属性が{n}件あります（onclick等）", { n: handlers.length }));
    const ids = Array.from(code.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi)).map((m) => m[1]);
    const dupIds = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))];
    if (dupIds.length > 0) issues.push(tr("重複しているidがあります: {ids}", { ids: dupIds.join(", ") }));
    if (!/<title[\s>]/i.test(code) && /<html[\s>]/i.test(code)) issues.push(tr("title要素がありません"));
    if (doc.querySelectorAll("script").length > 0) issues.push(tr("scriptタグが含まれています（プレビューでは実行されます）"));
    setLint(issues);
  };
  const onImport = async (f: File | undefined) => {
    if (!f) return;
    setCode(await f.text());
  };
  const goFullscreen = () => { void previewRef.current?.requestFullscreen?.().catch(() => undefined); };
  const previewWidth = device === "phone" ? "375px" : device === "tablet" ? "768px" : "100%";
  return (
    <div className={ROOT}>
      <AppHeader title={tr("HTMLプレビュー")} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{tr("サンプル:")}</span>
        {HTML_SAMPLES.map((sm) => (
          <button key={sm.nameKey} className={BTN2} onClick={() => setCode(sm.code)}>{tr(sm.nameKey)}</button>
        ))}
        <button className={BTN2} onClick={() => setFull((f) => !f)}>{full ? <I18nText jp={"分割表示に戻す"} /> : <I18nText jp={"プレビューだけ大きく"} />}</button>
        <span className="text-xs text-slate-500">{tr("自動保存されます")}</span>
      </div>
      <Section title={tr("編集ツール")}>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => setCode((c) => formatHtml(c))}>{tr("整形する")}</button>
          <button className={BTN2} onClick={() => setCode((c) => c.replace(/\n\s*/g, " ").replace(/\s{2,}/g, " ").trim())}>{tr("1行に圧縮")}</button>
          <button className={BTN2} onClick={() => doCopy(code)}>{tr("コードをコピー")}</button>
          <button className={BTN2} onClick={() => downloadText("page.html", code)}>{tr("HTMLファイルで保存")}</button>
          <label className={BTN2} style={{ cursor: "pointer" }}>{tr("ファイルから読み込む")}<input type="file" accept=".html,.htm,.txt" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} /></label>
          <button className={BTN2} onClick={() => { const name = new Date().toLocaleString(); setSnaps((p) => [{ name, code }, ...p].slice(0, 20)); }}>{tr("スナップショットを保存")}</button>
        </div>
        {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{tr("文字数")}: {stats.chars}</span>
          <span>{tr("行数")}: {stats.lines}</span>
          <span>{tr("タグ数")}: {stats.tags}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} flex-1`} value={find} onChange={(e) => setFind(e.target.value)} placeholder={tr("コード内を検索")} />
          {find && <span className="text-xs text-slate-600 dark:text-slate-300">{tr("{n}件見つかりました", { n: findCount })}</span>}
          <button className={BTN2} onClick={analyze}>{tr("構造を解析")}</button>
          <button className={BTN2} onClick={runLint}>{tr("簡易チェック")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${IN} flex-1`} value={repl} onChange={(e) => setRepl(e.target.value)} placeholder={tr("置換後の文字列")} />
          <button className={BTN2} disabled={!find} onClick={() => setCode((c) => c.split(find).join(repl))}>{tr("すべて置換")}</button>
        </div>
        {analysis && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span>{tr("要素")}: {analysis.tags}</span>
            <span>{tr("リンク")}: {analysis.links}</span>
            <span>{tr("画像")}: {analysis.images}</span>
            <span>{tr("スクリプト")}: {analysis.scripts}</span>
            <span>{tr("本文の文字数")}: {analysis.textLen}</span>
          </div>
        )}
        {lint && (
          <div className="flex flex-col gap-0.5 text-xs">
            {lint.length === 0
              ? <span className="text-emerald-500 dark:text-emerald-300">{tr("問題は見つかりませんでした")}</span>
              : lint.map((msg, i) => <span key={i} className="text-amber-600 dark:text-amber-300">⚠ {msg}</span>)}
          </div>
        )}
        {snaps.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className={SUB}>{tr("スナップショット")}</div>
            {snaps.map((s, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 text-xs ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="flex-1">{s.name}</span>
                <span className="text-slate-500 dark:text-slate-400">{tr("文字数")}: {s.code.length}</span>
                <button className="text-sky-300" onClick={() => setCode(s.code)}>{tr("復元")}</button>
                <button className="text-sky-300" onClick={() => doCopy(s.code)}>{tr("コピー")}</button>
                <button className="text-rose-300" onClick={() => setSnaps((p) => p.filter((_, j) => j !== i))}>{tr("削除")}</button>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title={tr("プレビュー設定")}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-sm"><Switch checked={auto} onChange={(v) => setAuto(v)} label={tr("入力に合わせて自動更新")} />{tr("入力に合わせて自動更新")}</label>
          {!auto && <button className={BTN} onClick={() => setApplied(code)}>{tr("プレビューを更新")}</button>}
          <div className="flex gap-1">
            <button className={device === "full" ? CHIP_ON : CHIP} onClick={() => setDevice("full")}>{tr("全幅")}</button>
            <button className={device === "phone" ? CHIP_ON : CHIP} onClick={() => setDevice("phone")}>{tr("スマホ幅")}</button>
            <button className={device === "tablet" ? CHIP_ON : CHIP} onClick={() => setDevice("tablet")}>{tr("タブレット幅")}</button>
          </div>
          <label className="flex items-center gap-1 text-sm"><Switch checked={darkBg} onChange={(v) => setDarkBg(v)} label={tr("暗い背景で表示")} />{tr("暗い背景で表示")}</label>
          <button className={BTN2} onClick={goFullscreen}>{tr("全画面でプレビュー")}</button>
        </div>
      </Section>
      <div className={`grid flex-1 grid-cols-1 gap-2 ${full ? "" : "sm:grid-cols-2"}`}>
        {!full && <textarea className={`${TA} h-full min-h-40`} value={code} onChange={(e) => setCode(e.target.value)} />}
        <div ref={previewRef} className={`flex justify-center overflow-auto rounded-xl p-1 ${darkBg ? "bg-slate-950" : "bg-slate-700"}`}>
          <iframe title="preview" className="h-full min-h-64 rounded-lg bg-white" style={{ width: previewWidth }} sandbox="allow-scripts" srcDoc={applied} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- グラデーション ---------------- */
const GRAD_PRESETS: { nameKey: string; c1: string; c2: string; c3?: string }[] = [
  { nameKey: "夕焼け", c1: "#f97316", c2: "#db2777", c3: "#7c3aed" },
  { nameKey: "海", c1: "#0ea5e9", c2: "#2563eb" },
  { nameKey: "森", c1: "#84cc16", c2: "#047857" },
  { nameKey: "ぶどう", c1: "#a78bfa", c2: "#6d28d9" },
  { nameKey: "桃", c1: "#fda4af", c2: "#f59e0b" },
  { nameKey: "夜空", c1: "#1e293b", c2: "#6366f1", c3: "#0ea5e9" },
  { nameKey: "炎", c1: "#facc15", c2: "#dc2626" },
  { nameKey: "ミント", c1: "#6ee7b7", c2: "#14b8a6" },
];
function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(sat * 100), Math.round(l * 100)];
}
function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360; const sn = s / 100; const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let rgb: [number, number, number] = [0, 0, 0];
  if (hn < 60) rgb = [c, x, 0]; else if (hn < 120) rgb = [x, c, 0]; else if (hn < 180) rgb = [0, c, x];
  else if (hn < 240) rgb = [0, x, c]; else if (hn < 300) rgb = [x, 0, c]; else rgb = [c, 0, x];
  return "#" + rgb.map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
}
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function GradientApp() {
  const [form, setForm] = useLocal("webos.gradient.v1", { c1: "#38bdf8", c2: "#a78bfa", c3: "#fb7185", angle: "135", use3: false, radial: false, repeat: false });
  const { c1, c2, c3, angle, use3, radial } = form;
  const setC1 = (v: string) => setForm((p) => ({ ...p, c1: v }));
  const setC2 = (v: string) => setForm((p) => ({ ...p, c2: v }));
  const setC3 = (v: string) => setForm((p) => ({ ...p, c3: v }));
  const setAngle = (v: string) => setForm((p) => ({ ...p, angle: v }));
  const setUse3 = (v: boolean) => setForm((p) => ({ ...p, use3: v }));
  const [copyMsg, doCopy] = useCopyMsg();
  const [gtype, setGtype] = useState<"linear" | "radial" | "conic">("linear");
  const [stops, setStops] = useState({ s1: 0, s2: 50, s3: 100 });
  const [outFmt, setOutFmt] = useState<"css" | "scss" | "tailwind" | "json" | "svg">("css");
  const [shape, setShape] = useState<"area" | "button" | "text" | "circle">("area");
  const [favs, setFavs] = useLocal<string[]>("webos.gradient.favs.v1", []);
  const angleNum = Number.isFinite(parseFloat(angle)) ? parseFloat(angle) : 0;
  const parts = use3
    ? `${c1} ${stops.s1}%, ${c3} ${stops.s2}%, ${c2} ${stops.s3}%`
    : `${c1} ${stops.s1}%, ${c2} ${stops.s3}%`;
  const isRadial = gtype === "radial" || (gtype === "linear" && radial);
  const baseCss = gtype === "conic"
    ? `conic-gradient(from ${angleNum}deg, ${parts})`
    : isRadial
      ? `radial-gradient(circle, ${parts})`
      : `linear-gradient(${angleNum}deg, ${parts})`;
  const css = form.repeat ? baseCss.replace(/^([a-z]+-gradient)/, "repeating-$1") : baseCss;
  const output = outFmt === "css" ? `background: ${css};`
    : outFmt === "scss" ? `$gradient: ${css};`
      : outFmt === "tailwind" ? `bg-[${css.replace(/\s+/g, "_")}]`
      : outFmt === "json" ? JSON.stringify({ type: gtype, angle: angleNum, colors: use3 ? [c1, c3, c2] : [c1, c2], stops: use3 ? [stops.s1, stops.s2, stops.s3] : [stops.s1, stops.s3] }, null, 2)
        : `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="${stops.s1}%" stop-color="${c1}"/>${use3 ? `<stop offset="${stops.s2}%" stop-color="${c3}"/>` : ""}<stop offset="${stops.s3}%" stop-color="${c2}"/></linearGradient></defs><rect width="400" height="200" fill="url(#g)"/></svg>`;
  const [h1, s1v, l1v] = hexToHsl(c1);
  const harmony: { nameKey: string; colors: string[] }[] = [
    { nameKey: "補色", colors: [hslToHex(h1 + 180, s1v, l1v)] },
    { nameKey: "類似色", colors: [hslToHex(h1 + 30, s1v, l1v), hslToHex(h1 - 30, s1v, l1v)] },
    { nameKey: "トライアド", colors: [hslToHex(h1 + 120, s1v, l1v), hslToHex(h1 + 240, s1v, l1v)] },
  ];
  const randomColor = () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`;
  const savePng = () => {
    const cv = document.createElement("canvas");
    cv.width = 800; cv.height = 450;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let grad: CanvasGradient;
    if (gtype === "conic" && typeof ctx.createConicGradient === "function") {
      grad = ctx.createConicGradient((angleNum * Math.PI) / 180, 400, 225);
    } else if (isRadial) {
      grad = ctx.createRadialGradient(400, 225, 20, 400, 225, 420);
    } else {
      const rad = ((angleNum - 90) * Math.PI) / 180;
      const x = Math.cos(rad) * 400; const y = Math.sin(rad) * 225;
      grad = ctx.createLinearGradient(400 - x, 225 - y, 400 + x, 225 + y);
    }
    grad.addColorStop(Math.min(1, Math.max(0, stops.s1 / 100)), c1);
    if (use3) grad.addColorStop(Math.min(1, Math.max(0, stops.s2 / 100)), c3);
    grad.addColorStop(Math.min(1, Math.max(0, stops.s3 / 100)), c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 800, 450);
    const a = document.createElement("a");
    a.download = "gradient.png";
    a.href = cv.toDataURL("image/png");
    a.click();
  };
  const colorField = (label: string, val: string, set: (v: string) => void) => (
    <label className={LBL}>{label}
      <span className="flex items-center gap-1">
        <input type="color" value={val} onChange={(e) => set(e.target.value)} className="h-9 w-12 rounded bg-slate-800" />
        <input className={`${IN} w-24 font-mono`} value={val} onChange={(e) => { const v = e.target.value; if (/^#[0-9a-fA-F]{0,6}$/.test(v)) set(v); }} />
      </span>
      <span className="flex items-center gap-2 text-[11px] text-slate-500">RGB {hexToRgb(val).join(", ")}<button type="button" className="text-sky-300" onClick={() => doCopy(val)}>{tr("コピー")}</button></span>
    </label>
  );
  return (
    <div className={ROOT}>
      <AppHeader title={tr("グラデーションCSS生成")} />
      <Section title={tr("プレビュー")}>
        {shape === "area" && <div className="h-32 rounded-xl ring-1 ring-slate-600" style={{ background: css }} />}
        {shape === "button" && <div className="flex justify-center py-4"><span className="rounded-full px-6 py-2.5 font-semibold text-white shadow" style={{ background: css }}>{tr("サンプルボタン")}</span></div>}
        {shape === "text" && <div className="py-3 text-center text-4xl font-extrabold" style={{ background: css, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>Gradient</div>}
        {shape === "circle" && <div className="flex justify-center py-2"><div className="h-28 w-28 rounded-full ring-1 ring-slate-600" style={{ background: css }} /></div>}
        <div className="flex flex-wrap gap-1">
          {([["area", "全面"], ["button", "ボタン"], ["text", "文字"], ["circle", "円"]] as const).map(([k, label]) => (
            <button key={k} className={shape === k ? CHIP_ON : CHIP} onClick={() => setShape(k)}>{tr(label)}</button>
          ))}
        </div>
      </Section>
      <Section title={tr("プリセットとランダム")}>
        <div className="flex flex-wrap gap-1">
          {GRAD_PRESETS.map((p) => (
            <button key={p.nameKey} className={CHIP} onClick={() => setForm((f) => ({ ...f, c1: p.c1, c2: p.c2, c3: p.c3 ?? f.c3, use3: !!p.c3 }))}>
              <span className="mr-1 inline-block h-3 w-6 rounded-full align-middle" style={{ background: `linear-gradient(90deg, ${p.c1}, ${p.c2})` }} />
              {tr(p.nameKey)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => setForm((p) => ({ ...p, c1: randomColor(), c2: randomColor(), c3: randomColor() }))}>{tr("ランダムな色で作る")}</button>
          <button className={BTN2} onClick={() => setForm((p) => ({ ...p, c1: p.c2, c2: p.c1 }))}>{tr("色1と色2を入れ替え")}</button>
          <button className={BTN2} onClick={() => setFavs((p) => [css, ...p.filter((x) => x !== css)].slice(0, 20))}>{tr("お気に入りに保存")}</button>
        </div>
      </Section>
      <Section title={tr("色と形")}>
        <div className="flex flex-wrap items-start gap-3">
          {colorField(tr("色1"), c1, setC1)}
          <label className="flex items-center gap-1 pt-6 text-sm"><Switch checked={use3} onChange={(v) => setUse3(v)} label={tr("中間色")} />{tr("中間色")}</label>
          {use3 && colorField(tr("中間色"), c3, setC3)}
          {colorField(tr("色2"), c2, setC2)}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className={SUB}>{tr("種類")}</span>
          {([["linear", "線形"], ["radial", "円形（radial）"], ["conic", "扇形（conic）"]] as const).map(([k, label]) => (
            <button key={k} className={gtype === k ? CHIP_ON : CHIP} onClick={() => { setGtype(k); if (k !== "linear") setForm((p) => ({ ...p, radial: false })); }}>{tr(label)}</button>
          ))}
        </div>
        <label className="flex items-center gap-1 text-sm"><Switch checked={!!form.repeat} onChange={(v) => setForm((p) => ({ ...p, repeat: v }))} label={tr("繰り返し（repeating）")} />{tr("繰り返し（repeating）")}</label>
        <div className="flex flex-col gap-1">
          <span className={SUB}>{tr("色1からの調和パレット")}</span>
          <div className="flex flex-wrap gap-2">
            {harmony.map((h) => (
              <span key={h.nameKey} className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">{tr(h.nameKey)}</span>
                {h.colors.map((hc) => (
                  <button key={hc} type="button" title={hc} className="h-6 w-6 rounded ring-1 ring-slate-400" style={{ background: hc }} onClick={() => { setC2(hc); }} />
                ))}
                <button type="button" className="text-[11px] text-sky-500 dark:text-sky-300" onClick={() => { setC2(h.colors[0]); if (h.colors[1]) { setUse3(true); setC3(h.colors[1]); } }}>{tr("色2に適用")}</button>
              </span>
            ))}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{tr("色見本を押すと色2に、適用ボタンで中間色までまとめて設定します")}</span>
        </div>
        {gtype === "linear" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className={LBL}>{tr("角度（deg）")}<input className={IN} type="number" value={angle} onChange={(e) => setAngle(e.target.value)} /></label>
            <div className="flex gap-1">
              {[0, 45, 90, 135, 180, 270].map((a) => (
                <button key={a} className={angleNum === a ? CHIP_ON : CHIP} onClick={() => setAngle(String(a))}>{a}°</button>
              ))}
            </div>
          </div>
        )}
        {gtype === "conic" && <label className={LBL}>{tr("開始角度（deg）")}<input className={IN} type="number" value={angle} onChange={(e) => setAngle(e.target.value)} /></label>}
        <div className="flex flex-col gap-1">
          <label className={LBL}>{tr("色1の位置")}: {stops.s1}%<input type="range" min={0} max={100} value={stops.s1} onChange={(e) => setStops((p) => ({ ...p, s1: Number(e.target.value) }))} /></label>
          {use3 && <label className={LBL}>{tr("中間色の位置")}: {stops.s2}%<input type="range" min={0} max={100} value={stops.s2} onChange={(e) => setStops((p) => ({ ...p, s2: Number(e.target.value) }))} /></label>}
          <label className={LBL}>{tr("色2の位置")}: {stops.s3}%<input type="range" min={0} max={100} value={stops.s3} onChange={(e) => setStops((p) => ({ ...p, s3: Number(e.target.value) }))} /></label>
        </div>
        {angle.trim() !== "" && !Number.isFinite(parseFloat(angle)) && <p className="text-xs text-amber-300">{tr("角度が数値でないため 0deg として表示しています。")}</p>}
      </Section>
      <Section title={tr("出力")}>
        <div className="flex flex-wrap gap-1">
          {(["css", "scss", "tailwind", "json", "svg"] as const).map((f) => (
            <button key={f} className={outFmt === f ? CHIP_ON : CHIP} onClick={() => setOutFmt(f)}>{f.toUpperCase()}</button>
          ))}
        </div>
        <div className="flex items-start gap-2 rounded-xl bg-slate-100 dark:bg-slate-900 p-2 font-mono text-xs ring-1 ring-slate-300 dark:ring-slate-700">
          <span className="flex-1 break-all">{output}</span>
          <button className={BTN2} onClick={() => doCopy(output)}>{tr("コピー")}</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={savePng}>{tr("PNG画像で保存")}</button>
          <button className={BTN2} onClick={() => downloadText("gradient.txt", output)}>{tr("ファイルに保存")}</button>
        </div>
        {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
      </Section>
      {favs.length > 0 && (
        <Section title={tr("お気に入り")}>
          <div className="flex flex-col gap-1">
            {favs.map((f, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 p-2 ring-1 ring-slate-300 dark:ring-slate-700">
                <span className="h-8 w-14 shrink-0 rounded" style={{ background: f }} />
                <span className="flex-1 break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">{f}</span>
                <button className="shrink-0 text-xs text-sky-300" onClick={() => doCopy(f)}>{tr("コピー")}</button>
                <button className="shrink-0 text-xs text-rose-300" onClick={() => setFavs((p) => p.filter((_, j) => j !== i))}>{tr("削除")}</button>
              </div>
            ))}
          </div>
        </Section>
      )}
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
  ".": ["     ", "     ", "     ", "     ", "  #  "], ",": ["     ", "     ", "     ", "  #  ", " #   "],
  ":": ["     ", "  #  ", "     ", "  #  ", "     "], ";": ["     ", "  #  ", "     ", "  #  ", " #   "],
  "'": ["  #  ", "  #  ", "     ", "     ", "     "], "/": ["    #", "   # ", "  #  ", " #   ", "#    "],
  "+": ["     ", "  #  ", "#####", "  #  ", "     "], "*": ["     ", "# # #", " ### ", "# # #", "     "],
  "=": ["     ", "#####", "     ", "#####", "     "], "(": ["   ##", "  #  ", "  #  ", "  #  ", "   ##"],
  ")": ["##   ", "  #  ", "  #  ", "  #  ", "##   "], "&": [" ### ", "#   #", " ### ", "#  # ", " ## #"],
  "%": ["##   #", "##  # ", "   #  ", "  # ##", "#   ##"], "$": [" ####", "# #  ", " ### ", "  # #", "#### "],
  "@": [" ### ", "#   #", "# ###", "#    ", " ### "], "_": ["     ", "     ", "     ", "     ", "#####"],
};
function renderAsciiLine(text: string, glyph: string, spacing: number, invert = false, hscale = 1): string[] {
  const rows = ["", "", "", "", ""];
  const gap = " ".repeat(spacing);
  for (const ch of text.toUpperCase().slice(0, 20).split("")) {
    const g = FONT[ch] ?? FONT["?"];
    for (let i = 0; i < 5; i++) {
      const src = invert ? g[i].replace(/#/g, "\u0001").replace(/ /g, glyph).replace(/\u0001/g, " ") : g[i].replace(/#/g, glyph);
      rows[i] += [...src].map((c) => c.repeat(hscale)).join("") + gap;
    }
  }
  return rows;
}
export function AsciiArtApp() {
  const [form, setForm] = useLocal("webos.asciiart.v1", { text: "WEB OS", glyph: "#" });
  const { text, glyph } = form;
  const setText = (v: string) => setForm((p) => ({ ...p, text: v }));
  const [copyMsg, doCopy] = useCopyMsg();
  const [customGlyph, setCustomGlyph] = useState("");
  const [spacing, setSpacing] = useState(1);
  const [mirror, setMirror] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [frame, setFrame] = useState(false);
  const [fontSize, setFontSize] = useState(14);
  const [invert, setInvert] = useState(false);
  const [hscale, setHscale] = useState(1);
  const [history, setHistory] = useLocal<{ text: string; glyph: string }[]>("webos.asciiart.history.v1", []);
  const effGlyph = customGlyph || glyph;
  const art = useMemo(() => {
    const blocks = text.split("\n").filter((l) => l.trim() !== "" || text.includes("\n")).slice(0, 4).map((line) => {
      let rows = renderAsciiLine(line, effGlyph, spacing, invert, hscale);
      if (mirror) rows = rows.map((r) => [...r].reverse().join(""));
      if (flipV) rows = [...rows].reverse();
      return rows.join("\n");
    });
    let out = blocks.join("\n\n");
    if (frame && out) {
      const lines = out.split("\n");
      const w = Math.max(...lines.map((l) => l.length));
      const top = `+${"-".repeat(w + 2)}+`;
      out = [top, ...lines.map((l) => `| ${l.padEnd(w)} |`), top].join("\n");
    }
    return out;
  }, [text, effGlyph, spacing, mirror, flipV, frame, invert, hscale]);
  const savePng = () => {
    const lines = art.split("\n");
    const cv = document.createElement("canvas");
    const fs = 16;
    const cw = fs * 0.62;
    cv.width = Math.max(10, Math.ceil(Math.max(...lines.map((l) => l.length)) * cw)) + 24;
    cv.height = lines.length * fs * 1.25 + 24;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.font = `${fs}px monospace`;
    ctx.fillStyle = "#6ee7b7";
    lines.forEach((l, i) => ctx.fillText(l, 12, 12 + fs * (i + 1) * 1.05));
    const a = document.createElement("a");
    a.download = "asciiart.png";
    a.href = cv.toDataURL("image/png");
    a.click();
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("アスキーアート生成")} />
      <Section title={tr("入力")}>
        <textarea className={`${TA} min-h-16 font-mono uppercase`} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("英数字で入力")} />
        <p className={SUB}>{tr("改行すると複数行のアートになります。対応文字：英字・数字・記号（.,:;' /+*=()&%$@_!?-）")}</p>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">{tr("使う文字")}</span>
          {["#", "●", "■", "★", "@", "%"].map((g) => (
            <button key={g} className={effGlyph === g && !customGlyph ? BTN : BTN2} onClick={() => { setCustomGlyph(""); setForm((p) => ({ ...p, glyph: g })); }}>{g}</button>
          ))}
          <input className={`${IN} w-24`} value={customGlyph} maxLength={3} onChange={(e) => setCustomGlyph(e.target.value)} placeholder={tr("自由な文字")} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => setHistory((p) => [{ text, glyph: effGlyph }, ...p].slice(0, 20))}>{tr("履歴に保存")}</button>
          <button className={BTN2} onClick={() => setText("")}>{tr("入力をクリア")}</button>
        </div>
      </Section>
      <Section title={tr("変形と表示")}>
        <label className={LBL}>{tr("文字の間隔")}: {spacing}<input type="range" min={0} max={4} value={spacing} onChange={(e) => setSpacing(Number(e.target.value))} /></label>
        <label className={LBL}>{tr("プレビューの文字サイズ")}: {fontSize}px<input type="range" min={8} max={28} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} /></label>
        <label className={LBL}>{tr("横の伸ばし")}: {hscale}<input type="range" min={1} max={3} value={hscale} onChange={(e) => setHscale(Number(e.target.value))} /></label>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1 text-sm"><Switch checked={mirror} onChange={(v) => setMirror(v)} label={tr("左右反転")} />{tr("左右反転")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={flipV} onChange={(v) => setFlipV(v)} label={tr("上下反転")} />{tr("上下反転")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={frame} onChange={(v) => setFrame(v)} label={tr("枠で囲む")} />{tr("枠で囲む")}</label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={invert} onChange={(v) => setInvert(v)} label={tr("文字と空白を入れ替える")} />{tr("文字と空白を入れ替える")}</label>
        </div>
      </Section>
      {text.trim() === "" ? <p className="text-sm text-slate-500 dark:text-slate-400">{tr("英数字を入力するとアスキーアートが表示されます（対応外の文字は「?」になります）。")}</p> : <pre className="overflow-auto rounded-2xl bg-slate-950 p-3 font-mono leading-tight text-emerald-300 ring-1 ring-slate-300 dark:ring-slate-700" style={{ fontSize }}>{art}</pre>}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={() => doCopy(art)}>{tr("コピー")}</button>
        <button className={BTN2} onClick={() => doCopy("\`\`\`\n" + art + "\n\`\`\`")}>{tr("コードブロックでコピー")}</button>
        {art && <span className="text-xs text-slate-500 dark:text-slate-400">{tr("行数")}: {art.split("\n").length} / {tr("最大の幅")}: {Math.max(...art.split("\n").map((l) => l.length))} / {tr("総文字数")}: {art.length}</span>}
        <button className={BTN2} onClick={() => downloadText("asciiart.txt", art)}>{tr("テキストで保存")}</button>
        <button className={BTN2} onClick={savePng}>{tr("PNG画像で保存")}</button>
        {copyMsg && <span className="text-xs text-emerald-300">{copyMsg}</span>}
      </div>
      {history.length > 0 && (
        <Section title={tr("履歴")}>
          <div className="flex flex-wrap gap-1">
            {history.map((hst, i) => (
              <button key={i} className={CHIP} onClick={() => { setText(hst.text); setCustomGlyph(""); setForm((p) => ({ ...p, glyph: hst.glyph })); }}>{hst.text.slice(0, 16) || tr("（空）")}（{hst.glyph}）</button>
            ))}
          </div>
          <button className={BTN2} onClick={() => setHistory([])}>{tr("履歴をすべて削除")}</button>
        </Section>
      )}
    </div>
  );
}

/* ---------------- バーコード ---------------- */
const C128 = "212222|222122|222221|121223|121322|131222|122213|122312|132212|221213|221312|231212|112232|122132|122231|113222|123122|123221|223211|221132|221231|213212|223112|312131|311222|321122|321221|312212|322112|322211|212123|212321|232121|111323|131123|131321|112313|132113|132311|211313|231113|231311|112133|112331|132131|113123|113321|133121|313121|211331|231131|213113|213311|213131|311123|311321|331121|312113|312311|332111|314111|221411|431111|111224|111422|121124|121421|141122|141221|112214|112412|122114|122411|142112|142211|241211|221114|413111|241112|134111|111242|121142|121241|114212|124112|124211|411212|421112|421211|212141|214121|412121|111143|111341|131141|114113|114311|411113|411311|113141|114131|311141|411131|211412|211214|211232|2331112".split("|");
const C39_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";
const C39_PATTERNS = "nnnwwnwnn|wnnwnnnnw|nnwwnnnnw|wnwwnnnnn|nnnwwnnnw|wnnwwnnnn|nnwwwnnnn|nnnwnnwnw|wnnwnnwnn|nnwwnnwnn|wnnnnwnnw|nnwnnwnnw|wnwnnwnnn|nnnnwwnnw|wnnnwwnnn|nnwnwwnnn|nnnnnwwnw|wnnnnwwnn|nnwnnwwnn|nnnnwwwnn|wnnnnnnww|nnwnnnnww|wnwnnnnwn|nnnnwnnww|wnnnwnnwn|nnwnwnnwn|nnnnnnwww|wnnnnnwwn|nnwnnnwwn|nnnnwnwwn|wwnnnnnnw|nwwnnnnnw|wwwnnnnnn|nwnnwnnnw|wwnnwnnnn|nwwnwnnnn|nwnnnnwnw|wwnnnnwnn|nwwnnnwnn|nwnwnwnnn|nwnwnnnwn|nwnnnwnwn|nnnwnwnwn".split("|");
const C39_STAR = "nwnnwnwnn";
const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const EAN_R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const EAN_PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += parseInt(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}
type BarcodeKind = "code128" | "code39" | "ean13" | "ean8";
interface BuiltBarcode { modules: string; label: string; note: string }
function buildBarcode(kind: BarcodeKind, raw: string, c39Checksum: boolean): BuiltBarcode | { error: string } {
  if (kind === "code128") {
    const clean = raw.replace(/[^\x20-\x7e]/g, "");
    if (!clean) return { error: "invalid" };
    if (clean.length !== raw.length) return { error: "stripped" };
    const values = [104, ...clean.split("").map((c) => c.charCodeAt(0) - 32)];
    let sum = 104;
    values.slice(1).forEach((v, i) => { sum += v * (i + 1); });
    values.push(sum % 103, 106);
    let modules = "";
    for (const v of values) {
      let bar = true;
      for (const d of C128[v]) { modules += (bar ? "1" : "0").repeat(parseInt(d)); bar = !bar; }
    }
    return { modules, label: clean, note: `check:${values[values.length - 2]}` };
  }
  if (kind === "code39") {
    const clean = raw.toUpperCase();
    if (!clean || [...clean].some((c) => !C39_CHARS.includes(c))) return { error: "invalid39" };
    let body = clean;
    let note = "";
    if (c39Checksum) {
      let sum = 0;
      for (const c of clean) sum += C39_CHARS.indexOf(c);
      const chk = C39_CHARS[sum % 43];
      body = clean + chk;
      note = `check:${chk}`;
    }
    const pats = [C39_STAR, ...body.split("").map((c) => C39_PATTERNS[C39_CHARS.indexOf(c)]), C39_STAR];
    let modules = "";
    for (const pat of pats) {
      let bar = true;
      for (const p of pat) { modules += (bar ? "1" : "0").repeat(p === "w" ? 3 : 1); bar = !bar; }
      modules += "0";
    }
    return { modules, label: `*${body}*`, note };
  }
  if (kind === "ean8") {
    const d8 = raw.replace(/\D/g, "");
    if (d8.length !== 7 && d8.length !== 8) return { error: "ean8len" };
    const first7 = d8.slice(0, 7);
    let sum8 = 0;
    for (let i = 0; i < 7; i++) sum8 += parseInt(first7[i]) * (i % 2 === 0 ? 3 : 1);
    const chk8 = (10 - (sum8 % 10)) % 10;
    if (d8.length === 8 && parseInt(d8[7]) !== chk8) return { error: "eancheck" };
    const full8 = first7 + String(chk8);
    let m8 = "101";
    for (let i = 0; i < 4; i++) m8 += EAN_L[parseInt(full8[i])];
    m8 += "01010";
    for (let i = 0; i < 4; i++) m8 += EAN_R[parseInt(full8[4 + i])];
    m8 += "101";
    return { modules: m8, label: full8, note: `check:${chk8}` };
  }
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 12 && digits.length !== 13) return { error: "eanlen" };
  const first12 = digits.slice(0, 12);
  const chk = ean13CheckDigit(first12);
  if (digits.length === 13 && parseInt(digits[12]) !== chk) return { error: "eancheck" };
  const full = first12 + String(chk);
  const parity = EAN_PARITY[parseInt(full[0])];
  let modules = "101";
  for (let i = 0; i < 6; i++) modules += (parity[i] === "L" ? EAN_L : EAN_G)[parseInt(full[1 + i])];
  modules += "01010";
  for (let i = 0; i < 6; i++) modules += EAN_R[parseInt(full[7 + i])];
  modules += "101";
  return { modules, label: full, note: `check:${chk}` };
}
interface DrawOpts { barH: number; unit: number; fg: string; bg: string; showLabel: boolean; fontSize: number }
function drawBarcode(cv: HTMLCanvasElement, built: BuiltBarcode, o: DrawOpts) {
  const quiet = 10;
  cv.width = (built.modules.length + quiet * 2) * o.unit;
  cv.height = o.barH + (o.showLabel ? o.fontSize + 12 : 8);
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = o.fg;
  let x = quiet * o.unit;
  for (const m of built.modules) {
    if (m === "1") ctx.fillRect(x, 4, o.unit, o.barH);
    x += o.unit;
  }
  if (o.showLabel) {
    ctx.font = `${o.fontSize}px monospace`;
    ctx.textAlign = "center";
    ctx.fillText(built.label, cv.width / 2, o.barH + o.fontSize + 6);
  }
}
function barcodeSvg(built: BuiltBarcode, o: DrawOpts): string {
  const quiet = 10;
  const w = (built.modules.length + quiet * 2) * o.unit;
  const h = o.barH + (o.showLabel ? o.fontSize + 12 : 8);
  let rects = "";
  let x = quiet * o.unit;
  let runStart = -1;
  const flush = (end: number) => { if (runStart >= 0) { rects += `<rect x="${runStart}" y="4" width="${end - runStart}" height="${o.barH}" fill="${o.fg}"/>`; runStart = -1; } };
  for (const m of built.modules) {
    if (m === "1" && runStart < 0) runStart = x;
    if (m === "0") flush(x);
    x += o.unit;
  }
  flush(x);
  const label = o.showLabel ? `<text x="${w / 2}" y="${o.barH + o.fontSize + 6}" font-family="monospace" font-size="${o.fontSize}" text-anchor="middle" fill="${o.fg}">${built.label.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${o.bg}"/>${rects}${label}</svg>`;
}
export function BarcodeApp() {
  const [text, setText] = useLocal("webos.barcode.v1", "WEBOS-2026");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kind, setKind] = useState<BarcodeKind>("code128");
  const [c39Checksum, setC39Checksum] = useState(false);
  const [barH, setBarH] = useState(84);
  const [unit, setUnit] = useState(2);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [showLabel, setShowLabel] = useState(true);
  const [fontSize, setFontSize] = useState(16);
  const [bulkText, setBulkText] = useState("");
  const [history, setHistory] = useLocal<{ text: string; kind: BarcodeKind }[]>("webos.barcode.history.v1", []);
  const [copyMsg, doCopy] = useCopyMsg();
  const built = useMemo(() => (text ? buildBarcode(kind, text, c39Checksum) : null), [kind, text, c39Checksum]);
  const errKey = built && "error" in built ? built.error : "";
  const errMsg = errKey === "invalid" ? tr("半角英数字・記号で入力してください（全角・日本語はバーコードにできません）")
    : errKey === "stripped" ? tr("バーコードにできない文字が含まれています")
      : errKey === "invalid39" ? tr("Code39で使える文字は英大文字・数字と記号（-. $/+%）です")
        : errKey === "eanlen" ? tr("EAN-13は12桁（チェックデジット自動計算）または13桁の数字で入力してください")
          : errKey === "ean8len" ? tr("EAN-8は7桁（チェックデジット自動計算）または8桁の数字で入力してください")
          : errKey === "eancheck" ? tr("チェックデジットが一致しません")
            : text.length === 0 ? tr("文字を入力するとバーコードが表示されます") : "";
  const opts: DrawOpts = { barH, unit, fg, bg, showLabel, fontSize };
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !built || "error" in built) return;
    drawBarcode(cv, built, opts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, barH, unit, fg, bg, showLabel, fontSize]);
  const bulkLines = useMemo(() => bulkText.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20), [bulkText]);
  const bulkBuilt = useMemo(() => bulkLines.map((l) => ({ line: l, b: buildBarcode(kind, l, c39Checksum) })), [bulkLines, kind, c39Checksum]);
  const bulkRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  useEffect(() => {
    bulkBuilt.forEach((item, i) => {
      const cv = bulkRefs.current[i];
      if (cv && !("error" in item.b)) drawBarcode(cv, item.b, { ...opts, barH: Math.min(barH, 64), unit: Math.max(1, unit - 1) });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulkBuilt, barH, unit, fg, bg, showLabel, fontSize]);
  const [imgMsg, setImgMsg] = useState("");
  const copyImage = async () => {
    const cv = canvasRef.current;
    if (!cv) return;
    try {
      const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/png"));
      if (blob && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setImgMsg(tr("画像をコピーしました"));
      } else {
        setImgMsg(tr("この環境では画像コピーに対応していません"));
      }
    } catch { setImgMsg(tr("この環境では画像コピーに対応していません")); }
    window.setTimeout(() => setImgMsg(""), 2500);
  };
  return (
    <div className={ROOT}>
      <AppHeader title={tr("バーコード生成")} />
      <Section title={tr("種類と内容")}>
        <div className="flex flex-wrap gap-1">
          {([["code128", "Code128"], ["code39", "Code39"], ["ean13", "EAN-13"], ["ean8", "EAN-8"]] as const).map(([k, label]) => (
            <button key={k} className={kind === k ? CHIP_ON : CHIP} onClick={() => setKind(k)}>{label}</button>
          ))}
          {kind === "code39" && <label className="flex items-center gap-1 text-sm"><Switch checked={c39Checksum} onChange={(v) => setC39Checksum(v)} label={tr("チェック文字を付ける")} />{tr("チェック文字を付ける")}</label>}
        </div>
        <input className={`${IN} font-mono`} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("半角英数字・記号")} />
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{tr("文字数")}: {text.length}</span>
          {built && !("error" in built) && <span>{tr("バー本数のもと（モジュール）")}: {built.modules.length}</span>}
          {built && !("error" in built) && built.note && <span>{built.note.replace("check:", `${tr("チェックデジット")}: `)}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={BTN2} onClick={() => text && setHistory((p) => [{ text, kind }, ...p.filter((h) => h.text !== text)].slice(0, 20))}>{tr("履歴に保存")}</button>
          <button className={BTN2} onClick={() => setText(kind === "ean13" ? "490123456789" : kind === "ean8" ? "4901234" : `ITEM-${Math.floor(Math.random() * 90000 + 10000)}`)}>{tr("サンプルを入れる")}</button>
        </div>
        {errMsg && <p className="text-sm text-amber-300">{errMsg}</p>}
      </Section>
      {!errMsg && built && !("error" in built) && (
        <Section title={tr("プレビュー")}>
          <div className="overflow-auto rounded-xl p-2 ring-1 ring-slate-600" style={{ background: bg }}><canvas ref={canvasRef} className="max-w-none" /></div>
          <div className="flex flex-wrap gap-2">
            <button className={BTN2} onClick={() => { if (!canvasRef.current) return; const a = document.createElement("a"); a.download = "barcode.png"; a.href = canvasRef.current.toDataURL("image/png"); a.click(); }}>{tr("PNGで保存")}</button>
            <button className={BTN2} onClick={() => downloadText("barcode.svg", barcodeSvg(built, opts))}>{tr("SVGで保存")}</button>
            <button className={BTN2} onClick={() => void copyImage()}>{tr("画像をコピー")}</button>
          </div>
          {copyMsg && <div className="text-xs text-emerald-300">{copyMsg}</div>}
          {imgMsg && <div className="text-xs text-emerald-300">{imgMsg}</div>}
        </Section>
      )}
      <Section title={tr("見た目の調整")}>
        <label className={LBL}>{tr("バーの高さ")}: {barH}px<input type="range" min={40} max={160} value={barH} onChange={(e) => setBarH(Number(e.target.value))} /></label>
        <label className={LBL}>{tr("バーの太さ")}: {unit}<input type="range" min={1} max={4} value={unit} onChange={(e) => setUnit(Number(e.target.value))} /></label>
        <label className={LBL}>{tr("文字の大きさ")}: {fontSize}px<input type="range" min={10} max={28} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} /></label>
        <div className="flex flex-wrap items-end gap-3">
          <label className={LBL}>{tr("バーの色")}<input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-9 w-14 rounded bg-slate-800" /></label>
          <label className={LBL}>{tr("背景色")}<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-9 w-14 rounded bg-slate-800" /></label>
          <label className="flex items-center gap-1 text-sm"><Switch checked={showLabel} onChange={(v) => setShowLabel(v)} label={tr("下の文字を表示")} />{tr("下の文字を表示")}</label>
        </div>
      </Section>
      <Section title={tr("まとめて生成")}>
        <textarea className={`${TA} min-h-16 font-mono`} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={tr("1行に1件ずつ入力（最大20件）")} />
        {bulkLines.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{tr("成功")}: {bulkBuilt.filter((x) => !("error" in x.b)).length} / {tr("失敗")}: {bulkBuilt.filter((x) => "error" in x.b).length}</span>
            <button className={BTN2} onClick={() => doCopy(bulkBuilt.filter((x) => !("error" in x.b)).map((x) => (x.b as BuiltBarcode).label).join("\n"))}>{tr("成功したラベルをコピー")}</button>
            {copyMsg && <span className="text-emerald-300">{copyMsg}</span>}
          </div>
        )}
        <div className="flex flex-col gap-2">
          {bulkBuilt.map((item, i) => (
            <div key={i} className="rounded-xl bg-white p-2">
              {"error" in item.b
                ? <span className="text-xs text-rose-600">{item.line}：{tr("作成できませんでした")}</span>
                : <canvas ref={(el) => { bulkRefs.current[i] = el; }} className="max-w-full" />}
            </div>
          ))}
        </div>
      </Section>
      {history.length > 0 && (
        <Section title={tr("履歴")}>
          <div className="flex flex-col gap-1">
            {history.map((hst, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2 py-1 ring-1 ring-slate-300 dark:ring-slate-700">
                <button className="flex-1 truncate text-left font-mono text-xs text-sky-300" onClick={() => { setText(hst.text); setKind(hst.kind); }}>{hst.text.slice(0, 20)}</button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">{hst.kind}</span>
                <button className="shrink-0 text-xs text-sky-300" onClick={() => doCopy(hst.text)}>{tr("コピー")}</button>
                <button className="shrink-0 text-xs text-rose-300" onClick={() => setHistory((p) => p.filter((_, j) => j !== i))}>{tr("削除")}</button>
              </div>
            ))}
          </div>
          <button className={BTN2} onClick={() => setHistory([])}>{tr("履歴をすべて削除")}</button>
        </Section>
      )}
    </div>
  );
}
