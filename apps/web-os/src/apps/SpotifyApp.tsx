import { useCallback, useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { t } from "../lib/i18n";
import "./i18n/SpotifyApp";
import { I18nText } from "../components/I18nText";

/**
 * Spotify — embed-player app (2026-11-28, graduated from the proxy
 * wrapper at the user's request: "キー待ち組を、登録なしでできるように").
 *
 * What is possible WITHOUT any registration (measured 2026-11-28):
 * Spotify's official embed player (open.spotify.com/embed/…) needs no
 * API key and no account. Its document answers 200 with no framing
 * block, so a track / album / playlist / artist / episode / show can
 * be played right inside this window from a pasted link. Logged-out
 * playback is Spotify's preview-length playback; users signed in to
 * Spotify in their browser get full playback (Spotify's own rule).
 *
 * What is NOT possible without registration (stays "APIキー待ち"):
 * search, charts/browse feeds and the user's own library all require
 * the Web API, which requires a Client ID (developer registration by
 * the user). This app therefore does NOT fake a search box: it opens
 * links, offers a few verified official editorial playlists, and
 * remembers recently opened items on-device.
 *
 * The shell is served with COEP: credentialless, so the iframe opts
 * into credentialless mode via a ref callback that sets the attribute
 * BEFORE assigning src (the established YouTube / TikTok pattern).
 *
 * B11 renovation (2026-12-01): tabbed layout (player / favourites /
 * queue / history) with on-device favourites (sortable), a listen-
 * later queue, per-item memos, last-item restore, history type
 * filter + per-item delete, link / share-text copy, a compact /
 * large player size switch and favourites export / import. All of
 * it is local bookkeeping around the same embed player; the player
 * itself is untouched.
 */

interface SpotItem {
  type: string;
  id: string;
  label: string;
}

const PRESETS: SpotItem[] = [
  { type: "playlist", id: "37i9dQZF1DXcBWIGoYBM5M", label: "Today's Top Hits" },
  { type: "playlist", id: "37i9dQZEVXbMDoHDwVN2tF", label: "Top 50 - Global" },
  { type: "playlist", id: "37i9dQZEVXbLRQDuF5jeBp", label: "Top 50 - USA" },
];

const HISTORY_KEY = "webos.spotify.history.v1";
const FAVS_KEY = "webos.spotify.favs.v1";
const QUEUE_KEY = "webos.spotify.queue.v1";
const MEMOS_KEY = "webos.spotify.memos.v1";
const LAST_KEY = "webos.spotify.last.v1";
const SIZE_KEY = "webos.spotify.size.v1";
const TYPES = ["track", "album", "playlist", "artist", "episode", "show"];

type Tab = "player" | "favs" | "queue" | "history";

function itemKey(x: SpotItem): string {
  return `${x.type}:${x.id}`;
}
function itemUrl(x: SpotItem): string {
  return `https://open.spotify.com/${x.type}/${x.id}`;
}

/** Parse a pasted Spotify URL / URI into {type, id}; null if invalid. */
function parseSpotifyInput(raw: string): SpotItem | null {
  const s = raw.trim();
  const uri = s.match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)$/);
  if (uri) return { type: uri[1], id: uri[2], label: s };
  const url = s.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/,
  );
  if (url) return { type: url[1], id: url[2], label: s };
  return null;
}

function loadItems(key: string): SpotItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as SpotItem[];
    return Array.isArray(arr) ? arr.filter((x) => x && TYPES.includes(x.type) && x.id) : [];
  } catch {
    return [];
  }
}
function saveItems(key: string, items: SpotItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* storage full/blocked: convenience data only */
  }
}
function loadMemos(): Record<string, string> {
  try {
    const raw = localStorage.getItem(MEMOS_KEY);
    const v = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export default function SpotifyApp() {
  const phone = usePhoneLayout();
  const [current, setCurrent] = useState<SpotItem>(() => {
    const last = loadItems(LAST_KEY)[0];
    return last ?? PRESETS[0];
  });
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SpotItem[]>(() => loadItems(HISTORY_KEY));
  const [favs, setFavs] = useState<SpotItem[]>(() => loadItems(FAVS_KEY));
  const [queue, setQueue] = useState<SpotItem[]>(() => loadItems(QUEUE_KEY));
  const [memos, setMemos] = useState<Record<string, string>>(loadMemos);
  const [tab, setTab] = useState<Tab>("player");
  const [favSort, setFavSort] = useState<"added" | "name">("added");
  const [histFilter, setHistFilter] = useState<string>("all");
  const [compact, setCompact] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIZE_KEY) === "compact";
    } catch {
      return false;
    }
  });
  const [copied, setCopied] = useState("");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");

  const open = useCallback((item: SpotItem) => {
    setCurrent(item);
    setError(null);
    saveItems(LAST_KEY, [item]);
    setHistory((prev) => {
      const next = [item, ...prev.filter((x) => itemKey(x) !== itemKey(item))].slice(0, 30);
      saveItems(HISTORY_KEY, next);
      return next;
    });
  }, []);

  const submit = useCallback(() => {
    const item = parseSpotifyInput(input);
    if (!item) {
      setError(t("Spotifyのリンクとして読み取れませんでした。曲・アルバム・プレイリストなどの共有リンクを貼ってください。"));
      return;
    }
    setInput("");
    open(item);
  }, [input, open]);

  const toggleFav = useCallback(
    (item: SpotItem) => {
      setFavs((prev) => {
        const has = prev.some((x) => itemKey(x) === itemKey(item));
        const next = has ? prev.filter((x) => itemKey(x) !== itemKey(item)) : [item, ...prev];
        saveItems(FAVS_KEY, next);
        return next;
      });
    },
    [],
  );
  const isFav = useCallback(
    (item: SpotItem) => favs.some((x) => itemKey(x) === itemKey(item)),
    [favs],
  );

  const addQueue = useCallback((item: SpotItem) => {
    setQueue((prev) => {
      if (prev.some((x) => itemKey(x) === itemKey(item))) return prev;
      const next = [...prev, item];
      saveItems(QUEUE_KEY, next);
      return next;
    });
  }, []);
  const removeQueue = useCallback((item: SpotItem) => {
    setQueue((prev) => {
      const next = prev.filter((x) => itemKey(x) !== itemKey(item));
      saveItems(QUEUE_KEY, next);
      return next;
    });
  }, []);
  const playNextInQueue = useCallback(() => {
    if (queue.length === 0) return;
    const [head, ...rest] = queue;
    setQueue(rest);
    saveItems(QUEUE_KEY, rest);
    open(head);
    setTab("player");
  }, [open, queue]);

  const setMemo = useCallback(
    (item: SpotItem, text: string) => {
      setMemos((prev) => {
        const next = { ...prev, [itemKey(item)]: text };
        try {
          localStorage.setItem(MEMOS_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const copyText = useCallback((text: string, mark: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(mark);
        window.setTimeout(() => setCopied(""), 1500);
      })
      .catch(() => {});
  }, []);

  const sortedFavs = useMemo(() => {
    if (favSort === "name") return [...favs].sort((a, b) => a.label.localeCompare(b.label));
    return favs;
  }, [favs, favSort]);

  const filteredHistory = useMemo(
    () => (histFilter === "all" ? history : history.filter((x) => x.type === histFilter)),
    [histFilter, history],
  );

  const exportFavs = useCallback(() => {
    const blob = new Blob([JSON.stringify(favs, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "spotify-favorites.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [favs]);

  const importFavs = useCallback(() => {
    try {
      const arr = JSON.parse(importText) as SpotItem[];
      if (!Array.isArray(arr)) throw new Error("not array");
      const valid = arr.filter((x) => x && TYPES.includes(x.type) && x.id);
      setFavs((prev) => {
        const seen = new Set(prev.map(itemKey));
        const next = [...prev, ...valid.filter((x) => !seen.has(itemKey(x)))];
        saveItems(FAVS_KEY, next);
        return next;
      });
      setImportText("");
      setImportMsg(t("取り込みました"));
    } catch {
      setImportMsg(t("読み取れませんでした。書き出したJSONを貼ってください。"));
    }
  }, [importText]);

  const embedSrc = `https://open.spotify.com/embed/${current.type}/${current.id}?utm_source=generator`;
  const tabs: { id: Tab; label: string }[] = [
    { id: "player", label: t("プレイヤー") },
    { id: "favs", label: t("お気に入り") },
    { id: "queue", label: t("あとで聴く") },
    { id: "history", label: t("履歴") },
  ];

  const itemRow = (item: SpotItem, opts: { inQueue?: boolean } = {}) => (
    <div
      key={itemKey(item)}
      className="flex items-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-900 px-3 py-2"
    >
      <button
        onClick={() => {
          open(item);
          setTab("player");
        }}
        className="min-w-0 flex-1 text-left"
        title={item.label}
      >
        <span className="block truncate text-sm text-slate-800 dark:text-slate-100">{item.label}</span>
        <span className="block text-[11px] text-slate-500">
          {item.type} / {item.id.slice(0, 10)}…
          {memos[itemKey(item)] ? ` ・ ${memos[itemKey(item)]}` : ""}
        </span>
      </button>
      <button
        onClick={() => toggleFav(item)}
        className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs hover:bg-slate-700"
        title={t("お気に入り")}
      >
        {<LucideGlyph name="star" size={16} color={isFav(item) ? "#f59e0b" : "#94a3b8"} />}
      </button>
      {opts.inQueue ? (
        <button
          onClick={() => removeQueue(item)}
          className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700"
          title={t("削除")}
        >
          <LucideGlyph name="x" size={14} />
        </button>
      ) : (
        <button
          onClick={() => addQueue(item)}
          className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700"
          title={t("あとで聴くに追加")}
        >
          ＋
        </button>
      )}
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100">
      <div className="border-b border-slate-200 dark:border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <LucideGlyph name="circle" size={16} color="#22c55e" />
          <span className="text-sm font-semibold">Spotify</span>
          <span className="rounded-full bg-emerald-900/70 px-2 py-0.5 text-[11px] text-emerald-200">
            {t("公式埋め込みプレイヤー")}
          </span>
          <span className="flex-1" />
          <div className="flex gap-1">
            {tabs.map((x) => (
              <button
                key={x.id}
                onClick={() => setTab(x.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  tab === x.id ? "bg-emerald-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                }`}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
        {tab === "player" && (
          <>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {t("登録なしで使えるプレイヤーです。ログインしていない場合は試聴版の長さで再生されます。検索と自分のライブラリはまだ使えません。")}
            </p>
            <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submit();
                }}
                placeholder={t("Spotifyのリンクを貼り付け（曲・アルバム・プレイリスト…）")}
                aria-label={t("Spotifyのリンクを貼り付け（曲・アルバム・プレイリスト…）")}
                className="min-w-0 flex-1 rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-emerald-600 focus:ring-2"
              />
              <button
                onClick={submit}
                className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                {t("開く")}
              </button>
            </div>
            {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => open(p)}
                  className={`rounded-full px-3 py-1 text-xs ${
                    current.id === p.id
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="max-w-56 truncate text-slate-500 dark:text-slate-400" title={current.label}>
                {t("再生中：")} {current.label}
              </span>
              <button
                onClick={() => toggleFav(current)}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {isFav(current) ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}
              </button>
              <button
                onClick={() => addQueue(current)}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {t("あとで聴くに追加")}
              </button>
              <button
                onClick={() => copyText(itemUrl(current), "link")}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {copied === "link" ? t("コピーしました") : t("リンクをコピー")}
              </button>
              <button
                onClick={() => copyText(`${current.label} ${itemUrl(current)}`, "share")}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {copied === "share" ? t("コピーしました") : t("共有用テキストをコピー")}
              </button>
              <button
                onClick={() => {
                  const v = !compact;
                  setCompact(v);
                  try {
                    localStorage.setItem(SIZE_KEY, v ? "compact" : "large");
                  } catch {
                    /* ignore */
                  }
                }}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
              >
                {compact ? t("プレイヤーを大きく") : t("プレイヤーを小さく")}
              </button>
            </div>
            <input
              value={memos[itemKey(current)] ?? ""}
              onChange={(e) => setMemo(current, e.target.value)}
              placeholder={t("このアイテムのメモ")}
              aria-label={t("このアイテムのメモ")}
              className="mt-2 w-full rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-emerald-600 focus:ring-2"
            />
          </>
        )}
      </div>

      {tab === "player" && (
        <>
          <div className={`bg-black ${compact ? "h-60 shrink-0" : "min-h-0 flex-1"}`}>
            <iframe
              key={embedSrc}
              ref={(el) => {
                if (!el) return;
                // COEP: credentialless shell — set the attribute BEFORE
                // assigning src, never as a JSX prop (YouTube pattern).
                el.setAttribute("credentialless", "");
                if (el.getAttribute("src") !== embedSrc) el.src = embedSrc;
              }}
              title="Spotify embed player"
              className="h-full w-full"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
            />
          </div>
          {queue.length > 0 && (
            <button
              onClick={playNextInQueue}
              className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-left text-xs text-emerald-300 hover:bg-slate-100 dark:bg-slate-800"
            >
              {t("次は「{label}」を聴く", { label: queue[0].label })}
            </button>
          )}
          <div className="border-t border-slate-200 dark:border-slate-800 px-3 py-1.5 text-right">
            <a
              href={itemUrl(current)}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-slate-500 dark:text-slate-400 underline hover:text-slate-700 dark:text-slate-200"
            >
              {t("Spotifyで開く")}
            </a>
          </div>
        </>
      )}

      {tab !== "player" && (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {tab === "favs" && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t("{count}件", { count: favs.length })}
                </span>
                <span className="flex-1" />
                <button
                  onClick={() => setFavSort((s) => (s === "added" ? "name" : "added"))}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {favSort === "added" ? t("追加順") : t("名前順")}
                </button>
                <button
                  onClick={exportFavs}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {t("書き出す")}
                </button>
              </div>
              {sortedFavs.length === 0 && (
                <p className="text-sm text-slate-500">{t("お気に入りはまだありません。")}</p>
              )}
              {sortedFavs.map((x) => itemRow(x))}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 p-3">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t("お気に入りを取り込む")}</div>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  className="mt-2 h-20 w-full resize-none rounded-xl bg-slate-950 p-2 text-xs text-slate-800 dark:text-slate-100 outline-none ring-emerald-600 focus:ring-2"
                  placeholder={t("書き出したJSONを貼り付け")}
                  aria-label={t("書き出したJSONを貼り付け")}
                />
                <div className="mt-2 flex items-center gap-2">
                  <button
                    onClick={importFavs}
                    className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                  >
                    {t("取り込む")}
                  </button>
                  {importMsg && <span className="text-[11px] text-slate-500 dark:text-slate-400">{importMsg}</span>}
                </div>
              </div>
            </>
          )}
          {tab === "queue" && (
            <>
              {queue.length === 0 && (
                <p className="text-sm text-slate-500">{t("「あとで聴く」はまだありません。")}</p>
              )}
              {queue.map((x) => itemRow(x, { inQueue: true }))}
            </>
          )}
          {tab === "history" && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {["all", ...TYPES].map((ty) => (
                  <button
                    key={ty}
                    onClick={() => setHistFilter(ty)}
                    className={`rounded-full px-2.5 py-1 text-[11px] ${
                      histFilter === ty ? "bg-emerald-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {ty === "all" ? t("すべて") : ty}
                  </button>
                ))}
                <span className="flex-1" />
                <button
                  onClick={() => {
                    setHistory([]);
                    saveItems(HISTORY_KEY, []);
                  }}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {t("履歴をすべて消す")}
                </button>
              </div>
              {filteredHistory.length === 0 && (
                <p className="text-sm text-slate-500">{t("履歴はまだありません。")}</p>
              )}
              {filteredHistory.map((x) => (
                <div key={itemKey(x)} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">{itemRow(x)}</div>
                  <button
                    onClick={() => {
                      const next = history.filter((h) => itemKey(h) !== itemKey(x));
                      setHistory(next);
                      saveItems(HISTORY_KEY, next);
                    }}
                    className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                    title={t("履歴から削除")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
