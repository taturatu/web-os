import { useEffect, useState } from "react";
import { NamedIcon, LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";
import { useChromebookMode } from "../lib/chromebookMode";

/**
 * Explore (Chromebook mode, 2026-12-02): the "使い方・ヒント" app —
 * ChromeOS how-to tips as a grid of cards, filterable by category.
 * Display only; opening another app is left to the launcher/shelf.
 * Cycle 3 additions: keyword search, persistent favorites (star +
 * favorites-only filter), and a per-card copy button.
 */

const FAV_KEY = "webos.explore.favorites.v1";

function loadFavorites(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

interface Tip {
  icon: string;
  category: string;
  title: string;
  body: string;
}

const CATEGORIES = ["すべて", "基本", "アプリとファイル", "便利な機能", "カスタマイズ"];

const TIPS: Tip[] = [
  {
    icon: "search",
    category: "基本",
    title: "ランチャーから何でも探す",
    body: "検索キーを押すとランチャーが開きます。アプリ名・ファイル名・Web の検索まで、打ち始めるだけで候補が出ます。",
  },
  {
    icon: "map-pin",
    category: "基本",
    title: "よく使うアプリはシェルフに固定",
    body: "ランチャーでアプリを右クリック（2本指タップ）して「シェルフに固定」を選ぶと、下のシェルフからいつでも1クリックで開けます。",
  },
  {
    icon: "folder-open",
    category: "アプリとファイル",
    title: "ファイルは「ファイル」アプリで管理",
    body: "ダウンロードしたファイルは「ダウンロード」フォルダに入ります。Google ドライブと並べて表示でき、ドラッグで移動もできます。",
  },
  {
    icon: "globe",
    category: "アプリとファイル",
    title: "Chrome が中心の OS",
    body: "Web ページはタブで開き、よく使うサイトは「その他のツール → ショートカットを作成」でアプリのようにウィンドウ化できます。",
  },
  {
    icon: "shopping-bag",
    category: "アプリとファイル",
    title: "アプリは Play ストアから追加",
    body: "Play ストア（この Web OS ではアプリストア）からアプリを追加できます。不要になったら同じ場所からアンインストールできます。",
  },
  {
    icon: "camera",
    category: "便利な機能",
    title: "スクリーンショットは Ctrl + F5",
    body: "画面全体は Ctrl + F5、範囲指定は Ctrl + Shift + F5。撮った画像は「ダウンロード」フォルダに保存されます。",
  },
  {
    icon: "app-window",
    category: "便利な機能",
    title: "ウィンドウを左右に並べる",
    body: "Alt + [ で左、Alt + ] で右にドッキング。資料を見ながらメモを取る、といった2画面作業が快適になります。",
  },
  {
    icon: "keyboard",
    category: "便利な機能",
    title: "ショートカットを覚えると速くなる",
    body: "「キーボードショートカット」アプリに主な一覧があります。まずは Alt + Tab（切り替え）と検索キー + L（ロック）から。",
  },
  {
    icon: "moon",
    category: "カスタマイズ",
    title: "夜間モードと壁紙",
    body: "クイック設定（右下の時刻をクリック）から夜間モードを切り替えられます。壁紙はデスクトップの右クリックから変更できます。",
  },
  {
    icon: "users",
    category: "カスタマイズ",
    title: "ユーザーごとに分かれるデータ",
    body: "設定・インストールしたアプリ・通知はユーザーごとに保存されます。Chromebookモードのデータは通常モードとは別々に保たれます。",
  },
  {
    icon: "lock-keyhole",
    category: "基本",
    title: "離席時はロック",
    body: "検索キー + L で画面をロックできます。自動ロックまでの時間は設定の「セキュリティとプライバシー」で変更できます。",
  },
  {
    icon: "save",
    category: "便利な機能",
    title: "オフラインでも使える",
    body: "ファイルや一部のアプリはオフラインでも動作します。旅行前に必要なファイルを「オフラインで利用可能」にしておくと安心です。",
  },
];

export default function ExploreApp() {
  const cb = useChromebookMode();
  const [category, setCategory] = useState("すべて");
  const [query, setQuery] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);
  const [copiedTitle, setCopiedTitle] = useState<string | null>(null);

  useEffect(() => {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);

  const toggleFavorite = (title: string) => {
    setFavorites((prev) => (prev.includes(title) ? prev.filter((v) => v !== title) : [...prev, title]));
  };

  const copyTip = async (tip: Tip) => {
    const text = `${tip.title}\n${tip.body}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API unavailable (permissions / insecure context): fall back to a temp textarea.
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      ta.remove();
    }
    setCopiedTitle(tip.title);
    window.setTimeout(() => setCopiedTitle((cur) => (cur === tip.title ? null : cur)), 1600);
  };

  const q = query.trim().toLowerCase();
  const tips = TIPS.filter((tip) => {
    if (category !== "すべて" && tip.category !== category) return false;
    if (favOnly && !favorites.includes(tip.title)) return false;
    if (q && !`${tip.title} ${tip.body} ${tip.category}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className={cb ? "flex h-full flex-col bg-[#f8f9fa] text-[#202124]" : "flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100"}>
      <div className={cb ? "m-3 mb-0 rounded-3xl bg-[#d3e3fd]/60 px-5 pb-4 pt-5 ring-1 ring-[#dadce0]" : "border-b border-white/10 px-4 pb-3 pt-4"}>
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <LucideGlyph name="compass" size={14} /> {t("使い方・ヒント")}
        </h1>
        <p className={cb ? "mt-1 text-xs text-[#5f6368]" : "mt-1 text-xs text-slate-500 dark:text-slate-400"}>
          {t("Chromebook（ChromeOS）の基本的な使い方と、知っておくと便利なヒントをまとめました。")}
        </p>
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={
                cb
                  ? `shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ${category === c ? "bg-[#1a73e8] text-white ring-[#1a73e8]" : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"}`
                  : `shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${category === c ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"}`
              }
            >
              {t(c)}
            </button>
          ))}
          <button
            onClick={() => setFavOnly((v) => !v)}
            aria-pressed={favOnly}
            className={
              cb
                ? `shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ${favOnly ? "bg-amber-500 text-white ring-amber-500" : "bg-white text-[#202124] ring-[#dadce0] hover:bg-[#f0f4f9]"}`
                : `shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${favOnly ? "bg-amber-500 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-white/10"}`
            }
          >
            <span className="inline-flex items-center gap-1"><LucideGlyph name="star" size={12} color="#f59e0b" /> {t("お気に入りのみ")}</span>
          </button>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <div className={cb ? "flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 ring-1 ring-[#dadce0] focus-within:ring-[#1a73e8]" : "flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 ring-1 ring-white/10 focus-within:ring-sky-500"}>
            <LucideGlyph name="search" size={12} className="shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("ヒントを検索（例：スクリーンショット）")}
              aria-label={t("ヒントを検索")}
              className={cb ? "min-w-0 flex-1 bg-transparent text-xs text-[#202124] outline-none placeholder:text-[#80868b]" : "min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-slate-500"}
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label={t("検索をクリア")} className="shrink-0 rounded-full px-1 text-xs opacity-70 hover:opacity-100"><LucideGlyph name="x" size={12} /></button>
            )}
          </div>
          <span className={cb ? "shrink-0 text-[11px] text-[#5f6368]" : "shrink-0 text-[11px] text-slate-500 dark:text-slate-400"}>
            {tips.length} / {TIPS.length} {t("件")}
          </span>
        </div>
      </div>
      <div className={cb ? "min-h-0 flex-1 overflow-y-auto px-4 py-4" : "min-h-0 flex-1 overflow-y-auto px-4 py-3"}>
        <div className={cb ? "grid grid-cols-1 gap-3 min-[560px]:grid-cols-2 2xl:grid-cols-3" : "grid grid-cols-1 gap-2 min-[560px]:grid-cols-2 2xl:grid-cols-3"}>
          {tips.map((tip) => (
            <article
              key={tip.title}
              className={cb ? "rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#dadce0] transition hover:shadow hover:ring-[#1a73e8]/40" : "rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/5 transition hover:bg-white/[0.07]"}
            >
              <div className="flex items-center gap-2">
                <NamedIcon name={tip.icon} size={24} />
                <span className={cb ? "rounded-full bg-[#f0f4f9] px-2 py-px text-[10px] text-[#0b57d0] ring-1 ring-[#dadce0]" : "rounded-full bg-white/5 px-2 py-px text-[10px] text-slate-500 dark:text-slate-400"}>
                  {t(tip.category)}
                </span>
                <button
                  onClick={() => toggleFavorite(tip.title)}
                  aria-pressed={favorites.includes(tip.title)}
                  aria-label={favorites.includes(tip.title) ? t("お気に入りから外す") : t("お気に入りに追加")}
                  title={favorites.includes(tip.title) ? t("お気に入りから外す") : t("お気に入りに追加")}
                  className={`ml-auto shrink-0 rounded-full px-1.5 text-base leading-none transition hover:scale-110 ${favorites.includes(tip.title) ? "text-amber-500" : cb ? "text-[#dadce0] hover:text-amber-400" : "text-slate-600 hover:text-amber-400"}`}
                >
                  {<LucideGlyph name="star" size={16} color={favorites.includes(tip.title) ? "#f59e0b" : "#94a3b8"} />}
                </button>
              </div>
              <h2 className="mt-2 text-sm font-semibold leading-snug">{t(tip.title)}</h2>
              <p className={cb ? "mt-1 text-[13px] leading-relaxed text-[#5f6368]" : "mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300"}>{t(tip.body)}</p>
              <div className="mt-2 flex justify-end">
                <button
                  onClick={() => void copyTip(tip)}
                  className={cb ? "rounded-full px-2.5 py-1 text-[11px] font-medium text-[#0b57d0] ring-1 ring-[#dadce0] hover:bg-[#f0f4f9]" : "rounded-full px-2.5 py-1 text-[11px] font-medium text-sky-400 ring-1 ring-white/10 hover:bg-white/10"}
                >
                  {copiedTitle === tip.title ? <span className="inline-flex items-center gap-1"><LucideGlyph name="check" size={12} /> {t("コピーしました")}</span> : <span className="inline-flex items-center gap-1"><LucideGlyph name="copy" size={12} /> {t("コピー")}</span>}
                </button>
              </div>
            </article>
          ))}
        </div>
        {tips.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p className={cb ? "text-sm text-[#80868b]" : "text-sm text-slate-500"}>
              {favOnly && favorites.length === 0 ? t("お気に入りはまだありません。☆を押すと追加できます") : t("ヒントがありません")}
            </p>
            {(query || category !== "すべて" || favOnly) && (
              <button
                onClick={() => { setQuery(""); setCategory("すべて"); setFavOnly(false); }}
                className={cb ? "mt-3 rounded-full bg-[#1a73e8] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1765cc]" : "mt-3 rounded-full bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"}
              >
                {t("絞り込みをリセット")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
