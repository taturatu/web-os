import { useCallback, useMemo, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { requestBrowserOpen } from "../lib/browserIntent";
import { relayFetch } from "../lib/relayFetch";
import { t } from "../lib/i18n";
import "./i18n/AmazonApp";
import { I18nText } from "../components/I18nText";

/**
 * Amazon.co.jp — real app (2026-11-28, graduated from the proxy
 * wrapper in the service real-app round; the 2026-11-26 audit's
 * "impossible" verdict is overturned by measurement).
 *
 * What is possible WITHOUT any registration (measured 2026-11-28):
 * Amazon's public search and product pages answer 200 with real
 * results when fetched through the Web OS relay's native-TLS egress
 * (55 result items on a test query, product pages with title / price
 * / hi-res image / feature bullets, no CAPTCHA). The same pages send
 * no CORS headers, so the app reads them via the relay (host on the
 * relay allowlist) and parses the HTML in-app. The earlier "blocked"
 * verdicts came from other egresses (automated-browser IPs got the
 * 503 robot page); the relay egress passes.
 *
 * Scope honesty: this is search + product viewing. Prices and stock
 * are the values at fetch time. Checkout / cart / order history need
 * an Amazon sign-in, so the buy flow hands off via the
 * "Amazonで開く" link — which opens the product page in the Web OS
 * browser (lib/browserIntent, Wave 3) rather than a new host tab. Availability of this path depends on
 * Amazon's bot judgement and can change; failures surface as an
 * error with retry instead of a fake catalogue.
 *
 * B11 renovation (2026-12-01): tabbed layout (search / favourites /
 * shopping list / history) with on-device favourite products, a
 * local shopping list with a running total, search + viewing
 * history, client-side result sorting (price / rating), a Prime-only
 * filter, per-product memos and target prices, a link copy action,
 * a grid density switch and favourites export. The relay scraping
 * above is unchanged; the shopping list is a local memo list, not
 * an Amazon cart.
 */

interface Product {
  asin: string;
  title: string;
  price: string;
  rating: string;
  reviews: string;
  image: string;
  prime: boolean;
}

interface ProductDetail extends Product {
  bullets: string[];
  hiRes: string;
}

const CHIPS = ["ワイヤレスイヤホン", "コーヒー豆", "キーボード", "水筒", "ボードゲーム"];

const FAVS_KEY = "webos.amazon.favs.v1";
const LIST_KEY = "webos.amazon.list.v1";
const SEARCHES_KEY = "webos.amazon.searches.v1";
const HIST_KEY = "webos.amazon.history.v1";
const MEMOS_KEY = "webos.amazon.memos.v1";
const TARGETS_KEY = "webos.amazon.targets.v1";
const COLS_KEY = "webos.amazon.cols.v1";

type Tab = "search" | "favs" | "list" | "history";
type SortMode = "relevance" | "priceAsc" | "priceDesc" | "rating";

/**
 * Price text for one .a-price element. The primary form is the
 * screen-reader span (.a-offscreen, e.g. "USD 17.46"); some page
 * variants omit it, leaving only the visual symbol/whole/fraction
 * spans — compose from those instead of dropping the price.
 */
function priceText(scope: ParentNode): string {
  const off = scope.querySelector(".a-price .a-offscreen")?.textContent?.trim();
  if (off) return off;
  const price = scope.querySelector(".a-price");
  if (!price) return "";
  const symbol = price.querySelector(".a-price-symbol")?.textContent?.trim() ?? "";
  const whole = price.querySelector(".a-price-whole")?.textContent?.trim() ?? "";
  const fraction = price.querySelector(".a-price-fraction")?.textContent?.trim() ?? "";
  if (!whole) return "";
  return `${symbol} ${whole}${fraction}`.trim();
}

/** Numeric value of a price string ("￥12,800" / "USD 17.46"); NaN if none. */
function priceNumber(price: string): number {
  const m = price.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
}
/** Sort key for price-ascending: a real 0 price stays 0 (the old
 * `|| Infinity` treated free items as priceless and sank them to
 * the end); only an unparseable price (NaN) sorts last. */
function priceSortKey(price: string): number {
  const n = priceNumber(price);
  return Number.isNaN(n) ? Infinity : n;
}
function ratingNumber(rating: string): number {
  const m = rating.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

function parseSearch(html: string): Product[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: Product[] = [];
  doc
    .querySelectorAll('[data-component-type="s-search-result"][data-asin]')
    .forEach((el) => {
      const asin = el.getAttribute("data-asin") ?? "";
      if (!asin) return;
      const img = el.querySelector("img.s-image");
      const title =
        el.querySelector("h2 span")?.textContent?.trim() ||
        img?.getAttribute("alt")?.trim() ||
        "";
      if (!title) return;
      const price = priceText(el);
      const rating = el.querySelector(".a-icon-alt")?.textContent?.trim() ?? "";
      const reviews =
        el.querySelector("span.a-size-base.s-underline-text")?.textContent?.trim() ?? "";
      let image = img?.getAttribute("src") ?? "";
      const srcset = img?.getAttribute("srcset");
      if (srcset) {
        const parts = srcset.split(",").map((s) => s.trim().split(" ")[0]).filter(Boolean);
        if (parts.length) image = parts[parts.length - 1];
      }
      const prime = !!el.querySelector(".a-icon-prime, [aria-label*='Prime']");
      out.push({ asin, title, price, rating, reviews, image, prime });
    });
  return out;
}

function parseDetail(html: string, asin: string): ProductDetail {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const title = doc.querySelector("#productTitle")?.textContent?.trim() ?? "";
  const corePrice = doc.querySelector("#corePrice_feature_div");
  const price =
    corePrice?.querySelector(".a-offscreen")?.textContent?.trim() ||
    (corePrice ? priceText(corePrice) : "") ||
    priceText(doc);
  const rating = doc.querySelector("#acrPopover")?.getAttribute("title")?.trim() ?? "";
  const reviews = doc.querySelector("#acrCustomerReviewText")?.textContent?.trim() ?? "";
  const hiRes = /"hiRes":"(https:[^"]+)"/.exec(html)?.[1]?.replace(/\\u0026/g, "&") ?? "";
  const image =
    hiRes || doc.querySelector("#landingImage")?.getAttribute("src")?.trim() || "";
  const bullets: string[] = [];
  doc.querySelectorAll("#feature-bullets li span.a-list-item").forEach((li) => {
    const text = li.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (text.length >= 4 && !bullets.includes(text)) bullets.push(text);
  });
  const prime = !!doc.querySelector("#primeBadge, .a-icon-prime");
  return { asin, title, price, rating, reviews, image, prime, bullets, hiRes };
}

function loadProducts(key: string): Product[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]") as Product[];
    return Array.isArray(v) ? v.filter((x) => x && x.asin) : [];
  } catch {
    return [];
  }
}
function saveProducts(key: string, items: Product[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}
function loadRecord(key: string): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, string>;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export default function AmazonApp() {
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<Tab>("search");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [sort, setSort] = useState<SortMode>("relevance");
  const [primeOnly, setPrimeOnly] = useState(false);
  const [cols, setCols] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(COLS_KEY));
      return v === 2 || v === 4 ? v : 3;
    } catch {
      return 3;
    }
  });
  const [favs, setFavs] = useState<Product[]>(() => loadProducts(FAVS_KEY));
  const [list, setList] = useState<Product[]>(() => loadProducts(LIST_KEY));
  const [searches, setSearches] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(SEARCHES_KEY) ?? "[]") as string[];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  const [hist, setHist] = useState<Product[]>(() => loadProducts(HIST_KEY));
  const [memos, setMemos] = useState<Record<string, string>>(() => loadRecord(MEMOS_KEY));
  const [targets, setTargets] = useState<Record<string, string>>(() => loadRecord(TARGETS_KEY));
  const [copied, setCopied] = useState(false);
  const reqRef = useRef(0);
  const detailReqRef = useRef(0);

  const search = useCallback(async (q: string) => {
    const req = ++reqRef.current;
    setQuery(q);
    setLoading(true);
    setError(null);
    setDetail(null);
    setSearched(true);
    setTab("search");
    setSearches((prev) => {
      const next = [q, ...prev.filter((x) => x !== q)].slice(0, 20);
      try {
        localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    try {
      const res = await relayFetch(`https://www.amazon.co.jp/s?k=${encodeURIComponent(q)}`, {
        timeoutMs: 45000,
        headers: { "accept-language": "ja-JP" },
      });
      if (res.status !== 200) throw new Error(`search ${res.status}`);
      const parsed = parseSearch(res.bodyText);
      if (reqRef.current !== req) return;
      if (parsed.length === 0) throw new Error("no results");
      setItems(parsed);
    } catch {
      if (reqRef.current !== req) return;
      setItems([]);
      setError(t("商品を取得できませんでした。Amazon側の制限の可能性があります。時間をおいて再試行してください。"));
    } finally {
      if (reqRef.current === req) setLoading(false);
    }
  }, []);

  const openDetail = useCallback(async (p: Product) => {
    const req = ++detailReqRef.current;
    setTab("search");
    setDetailLoading(true);
    setDetailError(null);
    setDetail({ ...p, bullets: [], hiRes: "" });
    setHist((prev) => {
      const next = [p, ...prev.filter((x) => x.asin !== p.asin)].slice(0, 30);
      saveProducts(HIST_KEY, next);
      return next;
    });
    try {
      const res = await relayFetch(`https://www.amazon.co.jp/dp/${p.asin}`, {
        timeoutMs: 45000,
        headers: { "accept-language": "ja-JP" },
      });
      if (res.status !== 200) throw new Error(`dp ${res.status}`);
      const d = parseDetail(res.bodyText, p.asin);
      if (detailReqRef.current !== req) return; // a newer detail open owns the panel
      setDetail({ ...d, title: d.title || p.title, price: d.price || p.price, image: d.image || p.image });
    } catch {
      if (detailReqRef.current === req) setDetailError(t("商品の詳細を取得できませんでした。"));
    } finally {
      if (detailReqRef.current === req) setDetailLoading(false);
    }
  }, []);

  const toggleFav = useCallback((p: Product) => {
    setFavs((prev) => {
      const has = prev.some((x) => x.asin === p.asin);
      const next = has ? prev.filter((x) => x.asin !== p.asin) : [p, ...prev];
      saveProducts(FAVS_KEY, next);
      return next;
    });
  }, []);
  const isFav = useCallback((asin: string) => favs.some((x) => x.asin === asin), [favs]);
  const toggleList = useCallback((p: Product) => {
    setList((prev) => {
      const has = prev.some((x) => x.asin === p.asin);
      const next = has ? prev.filter((x) => x.asin !== p.asin) : [...prev, p];
      saveProducts(LIST_KEY, next);
      return next;
    });
  }, []);
  const inList = useCallback((asin: string) => list.some((x) => x.asin === asin), [list]);

  const shownItems = useMemo(() => {
    let out = primeOnly ? items.filter((p) => p.prime) : [...items];
    if (sort === "priceAsc") out = out.sort((a, b) => priceSortKey(a.price) - priceSortKey(b.price));
    if (sort === "priceDesc") out = out.sort((a, b) => (priceNumber(b.price) || 0) - (priceNumber(a.price) || 0));
    if (sort === "rating") out = out.sort((a, b) => ratingNumber(b.rating) - ratingNumber(a.rating));
    return out;
  }, [items, primeOnly, sort]);

  const listTotal = useMemo(
    () => list.reduce((sum, p) => sum + (priceNumber(p.price) || 0), 0),
    [list],
  );

  const exportFavs = useCallback(() => {
    const text = favs.map((p) => `${p.title}\t${p.price}\thttps://www.amazon.co.jp/dp/${p.asin}`).join("\n");
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "amazon-favorites.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [favs]);

  const inDetail = detail !== null;
  const tabs: { id: Tab; label: string }[] = [
    { id: "search", label: t("検索") },
    { id: "favs", label: t("お気に入り") },
    { id: "list", label: t("買い物リスト") },
    { id: "history", label: t("履歴") },
  ];

  const productCard = (p: Product) => (
    <div key={p.asin} className="relative flex flex-col rounded-2xl bg-white p-2 shadow-sm">
      <button onClick={() => void openDetail(p)} className="flex flex-col text-left">
        {p.image && (
          <img src={p.image} alt="" loading="lazy" className="h-32 w-full rounded object-contain" />
        )}
        <span className="mt-2 line-clamp-2 text-xs leading-snug">{p.title}</span>
        {p.rating && (
          <span className="mt-1 text-[11px] text-neutral-500">
            {p.rating}
            {p.reviews ? ` （${p.reviews}）` : ""}
          </span>
        )}
        {p.price && <span className="mt-1 text-sm font-bold text-[#b12704]">{p.price}</span>}
        {p.prime && <span className="text-[11px] font-medium text-[#00a8e1]"><span className="inline-flex items-center gap-0.5"><LucideGlyph name="check" size={11} /> Prime</span></span>}
      </button>
      <div className="mt-1.5 flex gap-1">
        <button
          onClick={() => toggleFav(p)}
          className={`flex-1 rounded-full px-2 py-1 text-[11px] ${isFav(p.asin) ? "bg-amber-400 text-neutral-900" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
        >
          {isFav(p.asin) ? <I18nText jp={"お気に入り"} /> : <I18nText jp={"お気に入り"} />}
        </button>
        <button
          onClick={() => toggleList(p)}
          className={`flex-1 rounded-full px-2 py-1 text-[11px] ${inList(p.asin) ? "bg-emerald-600 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
        >
          {inList(p.asin) ? <I18nText jp={"リスト内"} /> : t("リストへ")}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-neutral-100 text-neutral-900">
      <div className="border-b border-neutral-300 bg-[#232f3e] px-3 py-2 text-white">
        <div className="flex items-center gap-2">
          <LucideGlyph name="package" size={16} />
          <span className="text-sm font-semibold">Amazon.co.jp</span>
          <span className="rounded-full bg-[#febd69] px-2 py-0.5 text-[11px] font-medium text-neutral-900">
            {t("検索・商品表示アプリ")}
          </span>
          <span className="flex-1" />
          <div className="flex gap-1">
            {tabs.map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  setTab(x.id);
                  setDetail(null);
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] ${tab === x.id ? "bg-[#febd69] text-neutral-900" : "bg-white/10 text-neutral-100 hover:bg-white/20"}`}
              >
                {x.label}
                {x.id === "list" && list.length > 0 ? ` (${list.length})` : ""}
              </button>
            ))}
          </div>
        </div>
        {tab === "search" && (
          <>
            <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && input.trim()) void search(input.trim());
                }}
                placeholder={t("商品を検索（例：ワイヤレスイヤホン）")}
                aria-label={t("商品を検索（例：ワイヤレスイヤホン）")}
                className="min-w-0 flex-1 rounded-full bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 outline-none ring-amber-400 focus:ring-2"
              />
              <button
                onClick={() => input.trim() && void search(input.trim())}
                className="rounded-full bg-[#febd69] px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-[#f3a847]"
              >
                {t("検索")}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {CHIPS.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    setInput(c);
                    void search(c);
                  }}
                  className="rounded-full bg-white/10 px-3 py-1 text-xs text-neutral-100 hover:bg-white/20"
                >
                  {c}
                </button>
              ))}
              {searches.length > 0 && (
                <>
                  <span className="ml-2 text-[11px] text-neutral-400">{t("検索履歴")}</span>
                  {searches.slice(0, 5).map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setInput(s);
                        void search(s);
                      }}
                      className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-neutral-300 hover:bg-white/15"
                    >
                      {s}
                    </button>
                  ))}
                </>
              )}
            </div>
            {searched && !loading && !error && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-neutral-400">{t("並び替え")}</span>
                {(
                  [
                    ["relevance", t("おすすめ順")],
                    ["priceAsc", t("価格が安い順")],
                    ["priceDesc", t("価格が高い順")],
                    ["rating", t("評価が高い順")],
                  ] as [SortMode, string][]
                ).map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => setSort(v)}
                    className={`rounded-full px-2.5 py-1 ${sort === v ? "bg-[#febd69] text-neutral-900" : "bg-white/10 text-neutral-100 hover:bg-white/20"}`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  onClick={() => setPrimeOnly((v) => !v)}
                  className={`rounded-full px-2.5 py-1 ${primeOnly ? "bg-[#00a8e1] text-white" : "bg-white/10 text-neutral-100 hover:bg-white/20"}`}
                >
                  {t("Primeのみ")}
                </button>
                <span className="flex-1" />
                {[2, 3, 4].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      setCols(n);
                      try {
                        localStorage.setItem(COLS_KEY, String(n));
                      } catch {
                        /* ignore */
                      }
                    }}
                    className={`rounded-full px-2.5 py-1 ${cols === n ? "bg-[#febd69] text-neutral-900" : "bg-white/10 text-neutral-100 hover:bg-white/20"}`}
                  >
                    {n} {t("列")}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {tab === "favs" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-xs text-neutral-500">{t("{count}件", { count: favs.length })}</span>
            <span className="flex-1" />
            <button
              onClick={exportFavs}
              className="rounded-full bg-neutral-200 px-3 py-1 text-[11px] text-neutral-700 hover:bg-neutral-300"
            >
              {t("書き出す")}
            </button>
          </div>
          {favs.length === 0 && <p className="text-sm text-neutral-500">{t("お気に入りはまだありません。")}</p>}
          <div className={`grid gap-3 ${phone ? "grid-cols-2" : "grid-cols-3"}`}>
            {favs.map((p) => productCard(p))}
          </div>
        </div>
      )}

      {tab === "list" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <p className="text-[11px] text-neutral-500">
            {t("このアプリの中だけの買い物メモです。実際の購入はAmazonのサイトで行います。")}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-sm font-semibold">
              {t("合計（目安）：")} ¥{listTotal.toLocaleString()}
            </span>
            <span className="flex-1" />
            <button
              onClick={() => {
                setList([]);
                saveProducts(LIST_KEY, []);
              }}
              className="rounded-full bg-neutral-200 px-3 py-1 text-[11px] text-neutral-700 hover:bg-neutral-300"
            >
              {t("リストを空にする")}
            </button>
          </div>
          {list.length === 0 && <p className="mt-2 text-sm text-neutral-500">{t("買い物リストは空です。")}</p>}
          <div className="mt-2 space-y-2">
            {list.map((p) => (
              <div key={p.asin} className="flex items-center gap-2 rounded-2xl bg-white p-2 shadow-sm">
                {p.image && <img src={p.image} alt="" className="h-12 w-12 rounded object-contain" />}
                <button onClick={() => void openDetail(p)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-xs">{p.title}</span>
                  {p.price && <span className="text-sm font-bold text-[#b12704]">{p.price}</span>}
                </button>
                <button
                  onClick={() => toggleList(p)}
                  className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-600 hover:bg-neutral-200"
                >
                  {t("削除")}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {hist.length > 0 && (
            <button
              onClick={() => {
                setHist([]);
                saveProducts(HIST_KEY, []);
              }}
              className="mb-2 rounded-full bg-neutral-200 px-3 py-1 text-[11px] text-neutral-700 hover:bg-neutral-300"
            >
              {t("履歴をすべて消す")}
            </button>
          )}
          {hist.length === 0 && <p className="text-sm text-neutral-500">{t("見た商品はまだありません。")}</p>}
          <div className={`grid gap-3 ${phone ? "grid-cols-2" : "grid-cols-3"}`}>
            {hist.map((p) => productCard(p))}
          </div>
        </div>
      )}

      {tab === "search" &&
        (inDetail ? (
          <div className="min-h-0 flex-1 overflow-y-auto bg-white px-4 py-3">
            <button
              onClick={() => setDetail(null)}
              className="mb-3 rounded-full bg-neutral-100 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-200"
            >
              {t("検索結果に戻る")}
            </button>
            <div className={`${phone ? "" : "mx-auto max-w-2xl"}`}>
              {detail.image && (
                <img src={detail.image} alt="" className="mx-auto max-h-80 w-auto rounded object-contain" />
              )}
              <h2 className="mt-3 text-base font-semibold leading-snug">{detail.title}</h2>
              {(detail.rating || detail.reviews) && (
                <p className="mt-1 text-xs text-neutral-500">
                  {detail.rating}
                  {detail.reviews ? ` （${detail.reviews}）` : ""}
                </p>
              )}
              {detail.price && <p className="mt-2 text-xl font-bold text-[#b12704]">{detail.price}</p>}
              {detail.prime && <p className="mt-1 text-xs font-medium text-[#00a8e1]"><span className="inline-flex items-center gap-0.5"><LucideGlyph name="check" size={11} /> Prime</span></p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  onClick={() => toggleFav(detail)}
                  className={`rounded-full px-3 py-1.5 text-xs ${isFav(detail.asin) ? "bg-amber-400 text-neutral-900" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}
                >
                  {isFav(detail.asin) ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}
                </button>
                <button
                  onClick={() => toggleList(detail)}
                  className={`rounded-full px-3 py-1.5 text-xs ${inList(detail.asin) ? "bg-emerald-600 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}
                >
                  {inList(detail.asin) ? <I18nText jp={"買い物リスト内"} /> : t("買い物リストに追加")}
                </button>
                <button
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(`https://www.amazon.co.jp/dp/${detail.asin}`)
                      .then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      })
                      .catch(() => {});
                  }}
                  className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-200"
                >
                  {copied ? t("コピーしました") : t("リンクをコピー")}
                </button>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input
                  value={memos[detail.asin] ?? ""}
                  onChange={(e) => {
                    const next = { ...memos, [detail.asin]: e.target.value };
                    setMemos(next);
                    try {
                      localStorage.setItem(MEMOS_KEY, JSON.stringify(next));
                    } catch {
                      /* ignore */
                    }
                  }}
                  placeholder={t("この商品のメモ")}
                  aria-label={t("この商品のメモ")}
                  className="rounded-full bg-neutral-100 px-3 py-2 text-xs outline-none ring-amber-400 focus:ring-2"
                />
                <div className="flex items-center gap-2">
                  <input
                    value={targets[detail.asin] ?? ""}
                    onChange={(e) => {
                      const next = { ...targets, [detail.asin]: e.target.value };
                      setTargets(next);
                      try {
                        localStorage.setItem(TARGETS_KEY, JSON.stringify(next));
                      } catch {
                        /* ignore */
                      }
                    }}
                    placeholder={t("目標価格（円）")}
                    aria-label={t("目標価格（円）")}
                    inputMode="numeric"
                    className="min-w-0 flex-1 rounded-full bg-neutral-100 px-3 py-2 text-xs outline-none ring-amber-400 focus:ring-2"
                  />
                  {targets[detail.asin] && detail.price && (
                    <span className="shrink-0 text-[11px] text-neutral-500">
                      {(() => {
                        const cur = priceNumber(detail.price);
                        const tgt = Number(targets[detail.asin].replace(/[^0-9]/g, ""));
                        if (!cur || !tgt) return "";
                        const diff = cur - tgt;
                        return diff <= 0
                          ? t("目標価格以下です")
                          : t("あと {diff} 円で目標価格", { diff: diff.toLocaleString() });
                      })()}
                    </span>
                  )}
                </div>
              </div>
              {detailLoading && <p className="mt-2 text-sm text-neutral-500">{t("詳細を読み込んでいます…")}</p>}
              {detailError && <p className="mt-2 text-sm text-red-600">{detailError}</p>}
              {detail.bullets.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5">
                  {detail.bullets.map((b, i) => (
                    <li key={i} className="text-sm leading-relaxed text-neutral-800">
                      {b}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <a
                  href={`https://www.amazon.co.jp/dp/${detail.asin}`}
                  rel="noreferrer"
                  onClick={(e) => {
                    // Wave 3: first choice is the Web OS browser
                    // (lib/browserIntent). The href stays so a
                    // long-press / modified click can still take the
                    // real-browser route.
                    e.preventDefault();
                    requestBrowserOpen(`https://www.amazon.co.jp/dp/${detail.asin}`);
                  }}
                  className="inline-block rounded-full bg-[#ffd814] px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-[#f7ca00]"
                >
                  {t("Amazonで開く（購入はこちら）")}
                </a>
              </div>
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {!searched && !loading && (
              <p className="text-sm text-neutral-500">{t("上の検索欄から商品を探してください。")}</p>
            )}
            {loading && <p className="text-sm text-neutral-500">{t("検索しています…")}</p>}
            {error && (
              <div>
                <p className="text-sm text-red-600">{error}</p>
                <button
                  onClick={() => query && void search(query)}
                  className="mt-2 rounded-full bg-neutral-200 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-300"
                >
                  {t("再試行")}
                </button>
              </div>
            )}
            <div
              className="grid gap-3"
              style={{ gridTemplateColumns: `repeat(${phone ? 2 : cols}, minmax(0, 1fr))` }}
            >
              {shownItems.map((p) => productCard(p))}
            </div>
            {searched && !loading && !error && shownItems.length === 0 && items.length > 0 && (
              <p className="mt-3 text-sm text-neutral-500">{t("条件に合う商品がありません。")}</p>
            )}
          </div>
        ))}
    </div>
  );
}
