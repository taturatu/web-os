import { useCallback, useEffect, useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { Switch } from "./packs/shared";

import { t } from "../lib/i18n";
import "./i18n/PasswordGenApp";
import { I18nText } from "../components/I18nText";
/** Password generator using crypto.getRandomValues (no Math.random). */

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{}<>?",
};

const WORDS = [
  "apple", "river", "mountain", "coffee", "planet", "garden", "silver", "window",
  "bridge", "ocean", "forest", "piano", "rocket", "sunset", "harbor", "meadow",
  "candle", "voyage", "marble", "cloud", "tiger", "lemon", "violin", "desert",
  "island", "pepper", "saddle", "temple", "walnut", "breeze", "cactus", "dolphin",
];

// 1.5: Japanese word list (romaji) for the phrase mode.
const JP_WORDS = [
  "sakura", "umi", "sora", "yama", "kawa", "hoshi", "tsuki", "ame",
  "kaze", "mori", "hana", "yuki", "niji", "hikari", "yume", "uta",
  "neko", "tori", "sakana", "machi", "hashi", "fune", "tetsudo", "jitensha",
  "hon", "tokei", "kasa", "megane", "ryokucha", "gohan", "tamago", "ringo",
];

function secureRandomInt(max: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let v: number;
  do {
    crypto.getRandomValues(buf);
    v = buf[0];
  } while (v >= limit);
  return v % max;
}

function shuffle(chars: string[]): string[] {
  const arr = [...chars];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const AMBIGUOUS = /[0O1lI]/g;

function crackTime(entropy: number): string {
  const seconds = Math.pow(2, Math.max(0, entropy - 1)) / 1e10;
  if (seconds < 60) return "< 1 min";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h`;
  if (seconds < 86400 * 365) return `${Math.round(seconds / 86400)} d`;
  const years = seconds / (86400 * 365);
  if (years < 1e6) return `${Math.round(years).toLocaleString()} y`;
  if (years < 1e9) return `${(years / 1e6).toFixed(1)}M y`;
  return `${(years / 1e9).toFixed(1)}B y`;
}

export default function PasswordGenApp() {
  const [savedCfg] = useState(() => {
    try { return JSON.parse(localStorage.getItem("webos.passwordgen.v1") || "{}") as { length?: number; use?: { lower: boolean; upper: boolean; digits: boolean; symbols: boolean }; noAmbiguous?: boolean; symbolsCustom?: string; phraseLang?: string }; } catch { return {}; }
  });
  const [length, setLength] = useState(savedCfg.length ?? 16);
  const [use, setUse] = useState(savedCfg.use ?? { lower: true, upper: true, digits: true, symbols: true });
  const [noAmbiguous, setNoAmbiguous] = useState(savedCfg.noAmbiguous ?? false);
  // 1.5: custom symbol set (persisted in the same v1 config object).
  const [symbolsCustom, setSymbolsCustom] = useState(savedCfg.symbolsCustom ?? "");
  const [phraseLang, setPhraseLang] = useState<"en" | "jp">(savedCfg.phraseLang === "jp" ? "jp" : "en");
  const [exclude, setExclude] = useState("");
  const [guarantee, setGuarantee] = useState(true);
  const [password, setPassword] = useState("");
  const [masked, setMasked] = useState(false);
  const [history, setHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("webos.passwordgen.history") ?? "[]") as string[]; } catch { return []; }
  });
  const [keepHistory, setKeepHistory] = useState(() => {
    try { return localStorage.getItem("webos.passwordgen.keepHistory") === "1"; } catch { return false; }
  });
  const [copied, setCopied] = useState(false);
  const [batchCount, setBatchCount] = useState(5);
  const [batch, setBatch] = useState<string[]>([]);
  const [phraseWords, setPhraseWords] = useState(4);
  const [phraseSep, setPhraseSep] = useState("-");
  const [phrase, setPhrase] = useState("");
  const [checkPw, setCheckPw] = useState("");
  const [checkMasked, setCheckMasked] = useState(true);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try { localStorage.setItem("webos.passwordgen.v1", JSON.stringify({ length, use, noAmbiguous, symbolsCustom, phraseLang })); } catch { /* ignore */ }
  }, [length, use, noAmbiguous, symbolsCustom, phraseLang]);
  useEffect(() => {
    try {
      localStorage.setItem("webos.passwordgen.keepHistory", keepHistory ? "1" : "0");
      localStorage.setItem("webos.passwordgen.history", JSON.stringify(keepHistory ? history : []));
    } catch { /* ignore */ }
  }, [history, keepHistory]);

  // 1.5: a non-empty custom symbol set replaces the default symbols.
  const symbolSet = symbolsCustom.trim() ? symbolsCustom : SETS.symbols;
  const setOf = useCallback((k: keyof typeof SETS) => (k === "symbols" ? symbolSet : SETS[k]), [symbolSet]);

  const buildPool = useCallback(() => {
    let pool = [
      ...(use.lower ? SETS.lower : ""),
      ...(use.upper ? SETS.upper : ""),
      ...(use.digits ? SETS.digits : ""),
      ...(use.symbols ? symbolSet : ""),
    ].join("");
    if (noAmbiguous) pool = pool.replace(AMBIGUOUS, "");
    if (exclude) pool = [...pool].filter((c) => !exclude.includes(c)).join("");
    return pool;
  }, [use, noAmbiguous, exclude, symbolSet]);

  const makeOne = useCallback((len: number) => {
    const pool = buildPool();
    if (!pool) return "";
    const chars: string[] = [];
    if (guarantee) {
      const sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((k) => use[k]);
      for (const k of sets) {
        let set = setOf(k);
        if (noAmbiguous) set = set.replace(AMBIGUOUS, "");
        if (exclude) set = [...set].filter((c) => !exclude.includes(c)).join("");
        if (set) chars.push(set[secureRandomInt(set.length)]);
      }
    }
    while (chars.length < len) chars.push(pool[secureRandomInt(pool.length)]);
    return shuffle(chars).slice(0, len).join("");
  }, [buildPool, guarantee, use, noAmbiguous, exclude, setOf]);

  const generate = useCallback(() => {
    const out = makeOne(length);
    if (!out) return;
    setPassword(out);
    setCopied(false);
    setHistory((h) => [out, ...h.filter((x) => x !== out)].slice(0, 20));
  }, [length, makeOne]);

  useEffect(() => {
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generateBatch = () => {
    // 1.5: batch results are de-duplicated (retry a few times per slot).
    const list: string[] = [];
    for (let i = 0; i < batchCount; i++) {
      let p = makeOne(length);
      let tries = 0;
      while (p && list.includes(p) && tries < 10) { p = makeOne(length); tries++; }
      if (p && !list.includes(p)) list.push(p);
    }
    setBatch(list);
  };

  const downloadBatch = () => {
    if (batch.length === 0) return;
    const blob = new Blob([batch.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "passwords.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const phraseList = phraseLang === "jp" ? JP_WORDS : WORDS;
  // Each word carries log2(list) bits for the pick plus 1 bit for the
  // capitalization coin flip; the trailing 2-digit number adds log2(90).
  const phraseEntropy = Math.round(phraseWords * (Math.log2(phraseList.length) + 1) + Math.log2(90));

  const generatePhrase = () => {
    const words: string[] = [];
    for (let i = 0; i < phraseWords; i++) {
      let w = phraseList[secureRandomInt(phraseList.length)];
      if (secureRandomInt(2) === 0) w = w.charAt(0).toUpperCase() + w.slice(1);
      words.push(w);
    }
    let out = words.join(phraseSep);
    out += phraseSep + String(secureRandomInt(90) + 10);
    setPhrase(out);
  };

  const generatePronounceable = () => {
    const cons = "bcdfghjklmnpqrstvwxz";
    const vows = "aeiou";
    let out = "";
    for (let i = 0; i < length; i++) {
      out += i % 2 === 0 ? cons[secureRandomInt(cons.length)] : vows[secureRandomInt(vows.length)];
    }
    if (use.upper) out = out.charAt(0).toUpperCase() + out.slice(1);
    if (use.digits) out += String(secureRandomInt(90) + 10);
    setPassword(out);
    setCopied(false);
    setHistory((h) => [out, ...h.filter((x) => x !== out)].slice(0, 20));
  };

  const poolSize = useMemo(() => buildPool().length, [buildPool]);
  const entropy = poolSize > 1 ? Math.round(length * Math.log2(poolSize)) : 0;
  const strength =
    entropy >= 100 ? { label: t("非常に強い"), cls: "bg-emerald-500", pct: 100 } :
    entropy >= 70 ? { label: t("強い"), cls: "bg-lime-500", pct: 75 } :
    entropy >= 45 ? { label: t("普通"), cls: "bg-amber-500", pct: 50 } :
    { label: t("弱い"), cls: "bg-red-500", pct: 25 };

  const checkAnalysis = useMemo(() => {
    if (!checkPw) return null;
    let pool = 0;
    if (/[a-z]/.test(checkPw)) pool += 26;
    if (/[A-Z]/.test(checkPw)) pool += 26;
    if (/[0-9]/.test(checkPw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(checkPw)) pool += 32;
    const ent = pool > 1 ? Math.round(checkPw.length * Math.log2(pool)) : 0;
    const checks = [
      { ok: checkPw.length >= 12, label: t("12文字以上") },
      { ok: /[a-z]/.test(checkPw) && /[A-Z]/.test(checkPw), label: t("大文字と小文字を含む") },
      { ok: /[0-9]/.test(checkPw), label: t("数字を含む") },
      { ok: /[^a-zA-Z0-9]/.test(checkPw), label: t("記号を含む") },
      { ok: !/(.)\1\1/.test(checkPw), label: t("同じ文字の連続がない") },
      { ok: !/^(.)\1+$/.test(checkPw), label: t("1文字だけの繰り返しではない") },
    ];
    return { ent, checks };
  }, [checkPw]);

  const useAsMain = (value: string) => {
    if (!value) return;
    setPassword(value);
    setMasked(false);
    setCopied(false);
    setNotice(t("メインのパスワードに設定しました"));
  };

  const copyText = async (text: string, isMain = false) => {
    try {
      await navigator.clipboard.writeText(text);
      if (isMain) setCopied(true);
      setNotice(t("コピーしました"));
    } catch { setNotice(t("コピーに失敗しました")); }
  };

  const applyPreset = (name: string) => {
    if (name === "web") { setLength(16); setUse({ lower: true, upper: true, digits: true, symbols: true }); }
    if (name === "strong") { setLength(32); setUse({ lower: true, upper: true, digits: true, symbols: true }); setNoAmbiguous(false); }
    if (name === "pin") { setLength(6); setUse({ lower: false, upper: false, digits: true, symbols: false }); }
    if (name === "simple") { setLength(12); setUse({ lower: true, upper: false, digits: true, symbols: false }); setNoAmbiguous(true); }
    setNotice(t("プリセットを適用しました"));
  };

  const toggle = (key: keyof typeof SETS) =>
    setUse((u) => {
      const next = { ...u, [key]: !u[key] };
      return Object.values(next).some(Boolean) ? next : u;
    });

  const labels: Record<keyof typeof SETS, string> = {
    lower: t("小文字 abc"),
    upper: t("大文字 ABC"),
    digits: t("数字 123"),
    symbols: t("記号 !@#"),
  };

  const sectionCls = "rounded-2xl bg-slate-100 dark:bg-slate-900/70 p-3 ring-1 ring-white/10";
  const smallBtn = "rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20";

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
      <div>
        <h1 className="text-base font-semibold">{t("パスワード生成")}</h1>
        <p className="text-[11px] text-slate-500">{t("乱数は crypto.getRandomValues を使用。生成したパスワードはブラウザの外に送信されません。")}</p>
      </div>

      <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 px-4 py-3 ring-1 ring-sky-500/30">
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all font-mono text-lg">{password ? (masked ? "•".repeat(password.length) : password) : "—"}</code>
          <button onClick={() => setMasked((m) => !m)} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">
            {masked ? t("表示") : t("隠す")}
          </button>
          <button onClick={() => void copyText(password, true)} className="shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-xs hover:bg-white/20">
            {copied ? <I18nText jp={"コピー済み"} /> : <I18nText jp={"コピー"} />}
          </button>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full ${strength.cls}`} style={{ width: `${strength.pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          {t("強さ:")}{strength.label}{t("（約")}{entropy} {t("ビット相当）")} · {t("解読目安")}: {crackTime(entropy)}
        </p>
        {notice && <p className="mt-1 text-xs text-emerald-300">{notice}</p>}
      </div>

      <div className={sectionCls}>
        <div className="mb-2 flex flex-wrap gap-1.5">
          <button className={smallBtn} onClick={() => applyPreset("web")}>{t("Web標準（16文字）")}</button>
          <button className={smallBtn} onClick={() => applyPreset("strong")}>{t("高強度（32文字）")}</button>
          <button className={smallBtn} onClick={() => applyPreset("pin")}>{t("PIN（6桁）")}</button>
          <button className={smallBtn} onClick={() => applyPreset("simple")}>{t("読み間違えにくい")}</button>
        </div>
        <label className="block">
          <span className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t("長さ")}</span>
            <span className="text-sm text-slate-800 dark:text-slate-100">{length} {t("文字")}</span>
          </span>
          <input type="range" min={4} max={64} value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full accent-sky-500" />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(SETS) as (keyof typeof SETS)[]).map((key) => (
            <button
              key={key}
              onClick={() => toggle(key)}
              className={`rounded-full px-3.5 py-1.5 text-sm ${use[key] ? "bg-sky-600 text-white" : "bg-white/10 text-slate-500 dark:text-slate-400 hover:bg-white/20"}`}
            >
              {labels[key]}
            </button>
          ))}
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Switch checked={noAmbiguous} onChange={(v) => setNoAmbiguous(v)} />
          {t("紛らわしい文字（0/O・1/l/I）を除外する")}</label>
        <label className="mt-1.5 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Switch checked={guarantee} onChange={(v) => setGuarantee(v)} />
          {t("選択した文字種を最低1文字ずつ含める")}</label>
        <label className="mt-2 block text-xs text-slate-500 dark:text-slate-400">
          {t("除外したい文字")}
          <input value={exclude} onChange={(e) => setExclude(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono text-sm text-white outline-none ring-sky-500 focus:ring-2" placeholder="<>{}[]" />
        </label>
        {use.symbols && (
          <label className="mt-2 block text-xs text-slate-500 dark:text-slate-400">
            {t("記号セット（カスタム）")}
            <input value={symbolsCustom} onChange={(e) => setSymbolsCustom(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono text-sm text-white outline-none ring-sky-500 focus:ring-2" placeholder={SETS.symbols} />
            <span className="mt-1 block text-[11px] text-slate-600">{t("空欄にすると既定の記号を使います")}</span>
          </label>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={generate} className="rounded-full bg-sky-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-sky-500">
            {<I18nText jp={"新しく生成"} />}</button>
          <button onClick={generatePronounceable} className={smallBtn}>{t("読みやすいパスワード")}</button>
        </div>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">{t("まとめて生成")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t("個数")}
            <select value={batchCount} onChange={(e) => setBatchCount(Number(e.target.value))} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-white outline-none">
              {[3, 5, 10, 20].map((n) => (<option key={n} value={n}>{n}</option>))}
            </select>
          </label>
          <button onClick={generateBatch} className="rounded-full bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500">{t("まとめて生成")}</button>
          {batch.length > 0 && (
            <button onClick={() => void copyText(batch.join("\n"))} className={smallBtn}>{t("すべてコピー")}</button>
          )}
          {batch.length > 0 && (
            <button onClick={downloadBatch} className={smallBtn}>{t("テキストで保存")}</button>
          )}
        </div>
        {batch.length > 0 && (
          <ul className="mt-2 space-y-1">
            {batch.map((b, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
                <code className="min-w-0 flex-1 truncate font-mono text-xs">{b}</code>
                <button onClick={() => useAsMain(b)} className="shrink-0 text-[11px] text-slate-600 dark:text-slate-300 hover:text-white">{t("これを使う")}</button>
                <button onClick={() => void copyText(b)} className="shrink-0 text-[11px] text-sky-300 hover:text-sky-200">{t("コピー")}</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">{t("覚えやすいフレーズ型")}</div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t("単語数")}
            <select value={phraseWords} onChange={(e) => setPhraseWords(Number(e.target.value))} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-white outline-none">
              {[3, 4, 5, 6].map((n) => (<option key={n} value={n}>{n}</option>))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t("単語の言語")}
            <select value={phraseLang} onChange={(e) => setPhraseLang(e.target.value as "en" | "jp")} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-white outline-none">
              <option value="en">{t("英語")}</option>
              <option value="jp">{t("日本語（ローマ字）")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t("区切り")}
            <select value={phraseSep} onChange={(e) => setPhraseSep(e.target.value)} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-white outline-none">
              <option value="-">-</option>
              <option value="_">_</option>
              <option value=".">.</option>
              <option value="">{t("なし")}</option>
            </select>
          </label>
          <button onClick={generatePhrase} className="rounded-full bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500">{t("フレーズを生成")}</button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{t("フレーズの強さ")}: {t("（約")}{phraseEntropy} {t("ビット相当）")} · {t("解読目安")}: {crackTime(phraseEntropy)}</p>
        {phrase && (
          <div className="mt-2 flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
            <code className="min-w-0 flex-1 break-all font-mono text-sm">{phrase}</code>
            <button onClick={() => useAsMain(phrase)} className="shrink-0 text-[11px] text-slate-600 dark:text-slate-300 hover:text-white">{t("これを使う")}</button>
            <button onClick={() => void copyText(phrase)} className="shrink-0 text-[11px] text-sky-300 hover:text-sky-200">{t("コピー")}</button>
          </div>
        )}
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">{t("パスワードチェッカー")}</div>
        <div className="flex items-center gap-2">
          <input
            type={checkMasked ? "password" : "text"}
            value={checkPw}
            onChange={(e) => setCheckPw(e.target.value)}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono text-sm outline-none ring-sky-500 focus:ring-2"
            placeholder={t("チェックしたいパスワードを入力")}
          />
          <button onClick={() => setCheckMasked((m) => !m)} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">
            {checkMasked ? t("表示") : t("隠す")}
          </button>
          {checkPw && (
            <button onClick={() => setCheckPw("")} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-500 hover:bg-white/20 hover:text-red-300">
              {t("クリア")}</button>
          )}
        </div>
        {checkAnalysis && (
          <div className="mt-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("推定エントロピー")}: {checkAnalysis.ent} {t("ビット相当")} · {t("解読目安")}: {crackTime(checkAnalysis.ent)}</p>
            <ul className="mt-1.5 space-y-1 text-xs">
              {checkAnalysis.checks.map((c) => (
                <li key={c.label} className={c.ok ? "text-emerald-300" : "text-slate-500"}>{c.ok ? <LucideGlyph name="check" size={12} /> : <LucideGlyph name="x" size={12} />} {c.label}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className={sectionCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("生成履歴")}</span>
          <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Switch checked={keepHistory} onChange={(v) => setKeepHistory(v)} />
            {t("履歴を保存する")}
          </label>
          {history.length > 0 && (
            <button onClick={() => setHistory([])} className="ml-auto text-[11px] text-slate-500 hover:text-red-300">{t("履歴を消す")}</button>
          )}
        </div>
        {!keepHistory && <p className="text-[11px] text-slate-600">{t("このセッションの履歴（保存されません）")}</p>}
        {history.length === 0 ? (
          <p className="text-[11px] text-slate-600">{t("まだ履歴がありません")}</p>
        ) : (
          <ul className="space-y-1">
            {history.map((h, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5">
                <code className="min-w-0 flex-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">{h}</code>
                <button onClick={() => useAsMain(h)} className="shrink-0 text-[11px] text-slate-600 dark:text-slate-300 hover:text-white">{t("これを使う")}</button>
                <button onClick={() => void copyText(h)} className="shrink-0 text-[11px] text-sky-300 hover:text-sky-200">{t("コピー")}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
