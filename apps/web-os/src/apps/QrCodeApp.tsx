import { useEffect, useMemo, useRef, useState } from "react";
import { Switch } from "./packs/shared";
import qrcode from "qrcode-generator";

import { t } from "../lib/i18n";
import "./i18n/QrCodeApp";
import { I18nText } from "../components/I18nText";
type EcLevel = "L" | "M" | "Q" | "H";
type ModuleStyle = "square" | "rounded" | "dots";
const SIZES = [256, 512, 1024] as const;

const PALETTES: { fg: string; bg: string }[] = [
  { fg: "#000000", bg: "#ffffff" },
  { fg: "#0ea5e9", bg: "#f0f9ff" },
  { fg: "#065f46", bg: "#ecfdf5" },
  { fg: "#7c2d12", bg: "#fff7ed" },
  { fg: "#581c87", bg: "#faf5ff" },
  { fg: "#ffffff", bg: "#111827" },
];

type ContentKind = "text" | "wifi" | "mail" | "tel" | "sms" | "vcard" | "event" | "geo";

type QrPreset = { name: string; fg: string; bg: string; level: EcLevel; style: ModuleStyle; quiet: number; transparent: boolean; caption: string; size: number };

function hexLuminance(hex: string): number {
  const m = hex.replace("#", "");
  const v = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const rgb = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [hexLuminance(a), hexLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function fmtDt(v: string): string {
  // datetime-local "2026-01-01T10:00" -> "20260101T100000"
  const base = v.replace(/[-:]/g, "");
  return base.length === 13 ? `${base}00` : base;
}

function drawQr(
  canvas: HTMLCanvasElement,
  text: string,
  level: EcLevel,
  size: number,
  fg: string,
  bg: string,
  style: ModuleStyle,
  quietModules: number,
  transparent: boolean,
  caption: string,
): { modules: number } {
  const qr = qrcode(0, level);
  qr.addData(text || " ");
  qr.make();
  const count = qr.getModuleCount();
  const modules = count + quietModules * 2;
  const scale = Math.max(1, Math.floor(size / modules));
  const px = modules * scale;
  const captionH = caption ? Math.round(scale * 4.2) : 0;
  canvas.width = px;
  canvas.height = px + captionH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { modules: count };
  if (!transparent) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, px, px + captionH);
  } else {
    ctx.clearRect(0, 0, px, px + captionH);
  }
  ctx.fillStyle = fg;
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!qr.isDark(r, c)) continue;
      const x = (c + quietModules) * scale;
      const y = (r + quietModules) * scale;
      if (style === "square") {
        ctx.fillRect(x, y, scale, scale);
      } else if (style === "dots") {
        ctx.beginPath();
        ctx.arc(x + scale / 2, y + scale / 2, scale / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const rad = scale / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, scale, scale, rad);
        ctx.fill();
      }
    }
  }
  if (caption) {
    ctx.fillStyle = fg;
    ctx.font = `600 ${Math.round(scale * 2.2)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(caption, px / 2, px + scale * 3.2);
  }
  return { modules: count };
}

export default function QrCodeApp() {
  const [kind, setKind] = useState<ContentKind>("text");
  const [text, setText] = useState("https://web-os-8z3.pages.dev/");
  const [wifi, setWifi] = useState({ ssid: "", pass: "", enc: "WPA", hidden: false });
  const [mail, setMail] = useState({ to: "", subject: "", body: "" });
  const [tel, setTel] = useState("");
  const [sms, setSms] = useState({ to: "", body: "" });
  const [vcard, setVcard] = useState({ name: "", phone: "", email: "", org: "" });
  const [event, setEvent] = useState({ title: "", start: "", end: "", location: "" });
  const [geo, setGeo] = useState({ lat: "", lng: "", query: "" });
  const [presetName, setPresetName] = useState("");
  const [presets, setPresets] = useState<QrPreset[]>(() => {
    try { return JSON.parse(localStorage.getItem("webos.qrcode.presets") ?? "[]") as QrPreset[]; } catch { return []; }
  });
  const [level, setLevel] = useState<EcLevel>("M");
  const [size, setSize] = useState<(typeof SIZES)[number]>(512);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [style, setStyle] = useState<ModuleStyle>("square");
  const [quiet, setQuiet] = useState(4);
  const [transparent, setTransparent] = useState(false);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState("");
  const [modules, setModules] = useState(0);
  const [notice, setNotice] = useState("");
  const [batchText, setBatchText] = useState("");
  const [batchUrls, setBatchUrls] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("webos.qrcode.history") ?? "[]") as string[]; } catch { return []; }
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const payload = useMemo(() => {
    if (kind === "wifi") {
      const esc = (s: string) => s.replace(/([\\;,:"'])/g, "\\$1");
      return `WIFI:T:${wifi.enc};S:${esc(wifi.ssid)};P:${esc(wifi.pass)};H:${wifi.hidden ? "true" : "false"};;`;
    }
    if (kind === "mail") return `mailto:${mail.to}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
    if (kind === "tel") return `tel:${tel}`;
    if (kind === "sms") return `sms:${sms.to}?&body=${encodeURIComponent(sms.body)}`;
    if (kind === "vcard") {
      return ["BEGIN:VCARD", "VERSION:3.0", `FN:${vcard.name}`, vcard.phone ? `TEL:${vcard.phone}` : "", vcard.email ? `EMAIL:${vcard.email}` : "", vcard.org ? `ORG:${vcard.org}` : "", "END:VCARD"].filter(Boolean).join("\n");
    }
    if (kind === "event") {
      return ["BEGIN:VEVENT", `SUMMARY:${event.title}`, event.start ? `DTSTART:${fmtDt(event.start)}` : "", event.end ? `DTEND:${fmtDt(event.end)}` : "", event.location ? `LOCATION:${event.location}` : "", "END:VEVENT"].filter(Boolean).join("\n");
    }
    if (kind === "geo") {
      return geo.query.trim() ? `geo:0,0?q=${encodeURIComponent(geo.query.trim())}` : `geo:${geo.lat || "0"},${geo.lng || "0"}`;
    }
    return text;
  }, [kind, text, wifi, mail, tel, sms, vcard, event, geo]);

  // 二巡目改善2: コントラスト比による読み取りやすさチェック
  const contrast = useMemo(() => contrastRatio(fg, bg), [fg, bg]);
  const contrastWarn = !transparent && contrast < 3;

  const byteLen = useMemo(() => new TextEncoder().encode(payload).length, [payload]);
  const version = modules > 0 ? Math.round((modules - 17) / 4) : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const res = drawQr(canvas, payload, level, size, fg, bg, style, quiet, transparent, caption);
      setModules(res.modules);
      setError("");
    } catch {
      setError(t("テキストが長すぎてQRコードに収まりません。短くするか、誤り訂正レベルを下げてください。"));
    }
  }, [payload, level, size, fg, bg, style, quiet, transparent, caption]);

  useEffect(() => {
    try { localStorage.setItem("webos.qrcode.history", JSON.stringify(history)); } catch { /* ignore */ }
  }, [history]);

  useEffect(() => {
    try { localStorage.setItem("webos.qrcode.presets", JSON.stringify(presets)); } catch { /* ignore */ }
  }, [presets]);

  // 二巡目改善3: 見た目の設定プリセット保存・適用・削除
  const savePreset = () => {
    const name = presetName.trim();
    if (!name) return;
    const p: QrPreset = { name, fg, bg, level, style, quiet, transparent, caption, size };
    setPresets((ps) => [p, ...ps.filter((x) => x.name !== name)].slice(0, 12));
    setPresetName("");
    setNotice(t("プリセットを保存しました"));
  };
  const applyPreset = (p: QrPreset) => {
    setFg(p.fg); setBg(p.bg); setLevel(p.level); setStyle(p.style); setQuiet(p.quiet);
    setTransparent(p.transparent); setCaption(p.caption); setSize(p.size as (typeof SIZES)[number]);
    setNotice(t("プリセットを適用しました"));
  };

  const rememberHistory = () => {
    if (!payload.trim()) return;
    setHistory((h) => [payload, ...h.filter((x) => x !== payload)].slice(0, 10));
    setNotice(t("履歴に保存しました"));
  };

  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "qrcode.png";
    a.click();
    rememberHistory();
  };

  const downloadSvg = () => {
    try {
      const qr = qrcode(0, level);
      qr.addData(payload || " ");
      qr.make();
      const count = qr.getModuleCount();
      const total = count + quiet * 2;
      let cells = "";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            cells += style === "dots"
              ? `<circle cx="${c + quiet + 0.5}" cy="${r + quiet + 0.5}" r="0.5" fill="${fg}"/>`
              : `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="${fg}"/>`;
          }
        }
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}">${transparent ? "" : `<rect width="${total}" height="${total}" fill="${bg}"/>`}${cells}</svg>`;
      const blob = new Blob([svg], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "qrcode.svg";
      a.click();
      URL.revokeObjectURL(url);
      rememberHistory();
    } catch { setError(t("テキストが長すぎてQRコードに収まりません。短くするか、誤り訂正レベルを下げてください。")); }
  };

  const copyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("blob");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice(t("画像をコピーしました"));
    } catch { setNotice(t("コピーに失敗しました")); }
  };

  const printQr = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<html><head><title>QR</title></head><body style="margin:24px;text-align:center"><img src="${canvas.toDataURL("image/png")}" style="max-width:90vw"/>${caption ? `<p>${caption}</p>` : ""}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const runBatch = () => {
    const lines = batchText.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20);
    const urls: string[] = [];
    for (const line of lines) {
      const c = document.createElement("canvas");
      try {
        drawQr(c, line, level, size, fg, bg, style, quiet, transparent, "");
        urls.push(c.toDataURL("image/png"));
      } catch { /* skip lines that do not fit */ }
    }
    setBatchUrls(urls);
    setNotice(t("{count}件のQRコードを作成しました", { "count": urls.length }));
  };

  const swapColors = () => { setFg(bg); setBg(fg); };

  const selectCls = "rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-white outline-none ring-sky-500 focus:ring-2";
  const inputCls = "w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2";
  const sectionCls = "rounded-2xl bg-slate-100 dark:bg-slate-900/70 p-3 ring-1 ring-white/10";
  const kindBtn = (k: ContentKind, label: string) => (
    <button
      key={k}
      onClick={() => setKind(k)}
      className={`rounded-full px-3 py-1.5 text-xs ${kind === k ? "bg-sky-600 text-white" : "bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/20"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
      <div>
        <h1 className="text-base font-semibold">{t("QRコード作成")}</h1>
        <p className="text-[11px] text-slate-500">{t("種類を選んで内容を入力すると、その場でQRコードができます")}</p>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {kindBtn("text", t("テキスト / URL"))}
          {kindBtn("wifi", t("Wi-Fi"))}
          {kindBtn("mail", t("メール"))}
          {kindBtn("tel", t("電話番号"))}
          {kindBtn("sms", t("SMS"))}
          {kindBtn("vcard", t("連絡先"))}
          {kindBtn("event", t("イベント"))}
          {kindBtn("geo", t("地図"))}
        </div>
        {kind === "text" && (
          <div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              className={`${inputCls} resize-none`}
              placeholder="https://example.com"
            />
            <div className="mt-1.5 flex gap-1.5">
              <button
                onClick={() => {
                  void navigator.clipboard.readText().then(
                    (clip) => { if (clip) { setText(clip); setNotice(t("貼り付けました")); } },
                    () => setNotice(t("貼り付けできませんでした")),
                  );
                }}
                className="rounded-full bg-white/10 px-3 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-white/20"
              >
                {t("クリップボードから貼り付け")}</button>
              {text && (
                <button
                  onClick={() => setText("")}
                  className="rounded-full bg-white/10 px-3 py-1 text-[11px] text-slate-500 hover:bg-white/20 hover:text-red-300"
                >
                  {t("クリア")}</button>
              )}
            </div>
          </div>
        )}
        {kind === "wifi" && (
          <div className="flex flex-col gap-2">
            <input value={wifi.ssid} onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })} className={inputCls} placeholder={t("ネットワーク名 (SSID)")} />
            <input value={wifi.pass} onChange={(e) => setWifi({ ...wifi, pass: e.target.value })} className={inputCls} placeholder={t("パスワード")} />
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <select value={wifi.enc} onChange={(e) => setWifi({ ...wifi, enc: e.target.value })} className={selectCls}>
                <option value="WPA">WPA/WPA2</option>
                <option value="WEP">WEP</option>
                <option value="nopass">{t("暗号化なし")}</option>
              </select>
              <label className="flex items-center gap-1.5">
                <Switch checked={wifi.hidden} onChange={(v) => setWifi({ ...wifi, hidden: v })} />
                {t("非公開ネットワーク")}
              </label>
            </div>
          </div>
        )}
        {kind === "mail" && (
          <div className="flex flex-col gap-2">
            <input value={mail.to} onChange={(e) => setMail({ ...mail, to: e.target.value })} className={inputCls} placeholder={t("宛先メールアドレス")} />
            <input value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} className={inputCls} placeholder={t("件名")} />
            <textarea value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} rows={2} className={`${inputCls} resize-none`} placeholder={t("本文")} />
          </div>
        )}
        {kind === "tel" && (
          <input value={tel} onChange={(e) => setTel(e.target.value)} className={inputCls} placeholder="09012345678" inputMode="tel" />
        )}
        {kind === "sms" && (
          <div className="flex flex-col gap-2">
            <input value={sms.to} onChange={(e) => setSms({ ...sms, to: e.target.value })} className={inputCls} placeholder={t("宛先電話番号")} inputMode="tel" />
            <textarea value={sms.body} onChange={(e) => setSms({ ...sms, body: e.target.value })} rows={2} className={`${inputCls} resize-none`} placeholder={t("本文")} />
          </div>
        )}
        {kind === "vcard" && (
          <div className="flex flex-col gap-2">
            <input value={vcard.name} onChange={(e) => setVcard({ ...vcard, name: e.target.value })} className={inputCls} placeholder={t("氏名")} />
            <input value={vcard.phone} onChange={(e) => setVcard({ ...vcard, phone: e.target.value })} className={inputCls} placeholder={t("電話番号")} inputMode="tel" />
            <input value={vcard.email} onChange={(e) => setVcard({ ...vcard, email: e.target.value })} className={inputCls} placeholder={t("メールアドレス")} />
            <input value={vcard.org} onChange={(e) => setVcard({ ...vcard, org: e.target.value })} className={inputCls} placeholder={t("会社・団体名")} />
          </div>
        )}
        {kind === "event" && (
          <div className="flex flex-col gap-2">
            <input value={event.title} onChange={(e) => setEvent({ ...event, title: e.target.value })} className={inputCls} placeholder={t("イベント名")} />
            <div className="flex flex-wrap gap-2">
              <label className="flex flex-1 flex-col gap-1 text-[11px] text-slate-500">{t("開始")}
                <input type="datetime-local" value={event.start} onChange={(e) => setEvent({ ...event, start: e.target.value })} className={inputCls} />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-[11px] text-slate-500">{t("終了")}
                <input type="datetime-local" value={event.end} onChange={(e) => setEvent({ ...event, end: e.target.value })} className={inputCls} />
              </label>
            </div>
            <input value={event.location} onChange={(e) => setEvent({ ...event, location: e.target.value })} className={inputCls} placeholder={t("場所")} />
          </div>
        )}
        {kind === "geo" && (
          <div className="flex flex-col gap-2">
            <input value={geo.query} onChange={(e) => setGeo({ ...geo, query: e.target.value })} className={inputCls} placeholder={t("場所の名前・住所で検索")} />
            <div className="flex gap-2">
              <input value={geo.lat} onChange={(e) => setGeo({ ...geo, lat: e.target.value })} className={inputCls} placeholder={t("緯度")} inputMode="decimal" />
              <input value={geo.lng} onChange={(e) => setGeo({ ...geo, lng: e.target.value })} className={inputCls} placeholder={t("経度")} inputMode="decimal" />
            </div>
          </div>
        )}
        <div className="mt-2 flex items-start gap-2 rounded-lg bg-white/5 px-2.5 py-2">
          <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">{payload}</code>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(payload).then(
                () => setNotice(t("コピーしました")),
                () => setNotice(t("コピーに失敗しました")),
              );
            }}
            className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-white/20"
          >
            {t("内容をコピー")}</button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          {byteLen} {t("バイト")} · {t("バージョン")} {version || "—"} · {modules || "—"} {t("モジュール")}
        </p>
        <p className={`mt-1 text-[11px] ${contrastWarn ? "font-medium text-amber-400" : "text-slate-500"}`}>
          {t("色のコントラスト比")} {contrast.toFixed(2)}:1{contrastWarn ? ` — ${t("コントラストが低く、読み取りにくい可能性があります")}` : ""}
        </p>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">{t("見た目と書き出し")}</div>
        <div className="flex flex-wrap items-end gap-3 text-xs text-slate-500 dark:text-slate-400">
          <label className="flex flex-col gap-1">
            {t("誤り訂正レベル")}<select value={level} onChange={(e) => setLevel(e.target.value as EcLevel)} className={selectCls}>
              <option value="L">{t("L（約7%復元）")}</option>
              <option value="M">{t("M（約15%復元）")}</option>
              <option value="Q">{t("Q（約25%復元）")}</option>
              <option value="H">{t("H（約30%復元）")}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t("PNGサイズ")}<select value={size} onChange={(e) => setSize(Number(e.target.value) as (typeof SIZES)[number])} className={selectCls}>
              {SIZES.map((s) => (
                <option key={s} value={s}>{s} {t("px 以下")}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t("ドットの形")}<select value={style} onChange={(e) => setStyle(e.target.value as ModuleStyle)} className={selectCls}>
              <option value="square">{t("四角")}</option>
              <option value="rounded">{t("丸角")}</option>
              <option value="dots">{t("丸")}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t("余白（モジュール数）")}<select value={quiet} onChange={(e) => setQuiet(Number(e.target.value))} className={selectCls}>
              {[0, 2, 4, 6, 8].map((q) => (<option key={q} value={q}>{q}</option>))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t("コードの色")}<input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-9 w-14 cursor-pointer rounded-lg bg-slate-100 dark:bg-slate-800 p-1" />
          </label>
          <label className="flex flex-col gap-1">
            {t("背景色")}<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-9 w-14 cursor-pointer rounded-lg bg-slate-100 dark:bg-slate-800 p-1" />
          </label>
          <button onClick={swapColors} className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-white/20">{t("色を入れ替え")}</button>
          <label className="flex items-center gap-1.5 pb-1 text-slate-600 dark:text-slate-300">
            <Switch checked={transparent} onChange={(v) => setTransparent(v)} />
            {t("背景を透明にする")}
          </label>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">{t("色の組み合わせ")}</span>
          {PALETTES.map((p) => (
            <button
              key={p.fg + p.bg}
              onClick={() => { setFg(p.fg); setBg(p.bg); setTransparent(false); }}
              className="h-6 w-9 overflow-hidden rounded-md ring-1 ring-white/20"
              title={`${p.fg} / ${p.bg}`}
            >
              <span className="block h-full w-full" style={{ background: `linear-gradient(135deg, ${p.fg} 50%, ${p.bg} 50%)` }} />
            </button>
          ))}
        </div>
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          className={`${inputCls} mt-2`}
          placeholder={t("QRの下に表示する文字（任意）")}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} className="w-44 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs outline-none" placeholder={t("プリセット名")} />
          <button onClick={savePreset} className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20">{t("現在の見た目を保存")}</button>
          {presets.map((p) => (
            <span key={p.name} className="flex items-center gap-1 rounded-full bg-white/5 py-0.5 pl-2 pr-1 ring-1 ring-white/10">
              <button onClick={() => applyPreset(p)} className="text-xs hover:text-sky-300">{p.name}</button>
              <button onClick={() => setPresets((ps) => ps.filter((x) => x.name !== p.name))} className="rounded-full px-1 text-[11px] text-slate-500 hover:text-red-300" aria-label={t("削除")}>×</button>
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col items-center gap-3">
        <div
          className="rounded-2xl p-2 ring-1 ring-white/10"
          style={transparent
            ? { backgroundImage: "repeating-conic-gradient(#334155 0% 25%, #1e293b 0% 50%)", backgroundSize: "16px 16px" }
            : { backgroundColor: bg }}
        >
          <canvas ref={canvasRef} className="block h-auto max-w-[280px]" />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={download} disabled={!!error} className="rounded-full bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40">
            {<I18nText jp={"PNGで保存"} />}</button>
          <button onClick={downloadSvg} disabled={!!error} className="rounded-full bg-white/10 px-4 py-2 text-sm hover:bg-white/20 disabled:opacity-40">
            {<I18nText jp={"SVGで保存"} />}</button>
          <button onClick={() => void copyImage()} disabled={!!error} className="rounded-full bg-white/10 px-4 py-2 text-sm hover:bg-white/20 disabled:opacity-40">
            {t("画像をコピー")}</button>
          <button onClick={printQr} disabled={!!error} className="rounded-full bg-white/10 px-4 py-2 text-sm hover:bg-white/20 disabled:opacity-40">
            {t("印刷")}</button>
        </div>
        {notice && <p className="text-xs text-emerald-300">{notice}</p>}
        <p className="text-[11px] text-slate-500">{t("読み取りは「QRリーダー」アプリから使えます")}</p>
      </div>

      <div className={sectionCls}>
        <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">{t("まとめて作成（1行に1件）")}</div>
        <textarea value={batchText} onChange={(e) => setBatchText(e.target.value)} rows={3} className={`${inputCls} resize-none`} placeholder={"https://example.com\nhttps://example.org"} />
        <button onClick={runBatch} className="mt-2 rounded-full bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500">{t("まとめて作成")}</button>
        {batchUrls.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3">
            {batchUrls.map((u, i) => (
              <a key={i} href={u} download={`qrcode-${i + 1}.png`} className="block rounded-lg bg-white p-1.5 ring-1 ring-white/20 hover:ring-sky-400">
                <img src={u} alt={`QR ${i + 1}`} className="h-20 w-20" />
                <span className="mt-1 block text-center text-[10px] text-slate-700">{t("タップで保存")}</span>
              </a>
            ))}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className={sectionCls}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("作成履歴")}</span>
            <button onClick={() => setHistory([])} className="text-[11px] text-slate-500 hover:text-red-300">{t("履歴を消す")}</button>
          </div>
          <ul className="space-y-1">
            {history.map((h, i) => (
              <li key={i}>
                <button
                  onClick={() => { setKind("text"); setText(h); }}
                  className="w-full truncate rounded-lg bg-white/5 px-2.5 py-1.5 text-left font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white/10"
                >
                  {h}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
