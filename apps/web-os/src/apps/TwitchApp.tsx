import { useCallback, useMemo, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { t } from "../lib/i18n";
import "./i18n/TwitchApp";
import { I18nText } from "../components/I18nText";

/**
 * Twitch — embed-player app (2026-11-28, graduated from the proxy
 * wrapper at the user's request: "キー待ち組を、登録なしでできるように").
 *
 * What is possible WITHOUT any registration (measured 2026-11-28):
 * Twitch's official embed player (player.twitch.tv for live/VOD,
 * clips.twitch.tv/embed for clips) needs no Client ID. It gates on
 * the `parent` query parameter instead: the response's CSP
 * frame-ancestors echoes the parent we pass, so we pass this origin's
 * own hostname (works on the main / CF / proxy origins alike).
 * Channel name, video URL or clip URL → watch right in this window.
 *
 * What is NOT possible without registration (stays "Client ID待ち"):
 * search, category browsing and follow lists all require the Helix
 * API, which requires a Client ID (developer registration by the
 * user). This app therefore has no fake browse UI: channel input,
 * pasted URLs, and an on-device recent list.
 *
 * The shell is served with COEP: credentialless, so the iframe opts
 * into credentialless mode via a ref callback that sets the attribute
 * BEFORE assigning src (the established YouTube / TikTok pattern).
 *
 * B11 renovation (2026-12-01): tabbed layout (player / favourites /
 * history), on-device favourites (sortable, export / import), a
 * two-screen multi view, a mute-on-open default switch, per-target
 * memos, last-target restore, history kind filter + per-item
 * delete, and a link copy action. The embed player itself and its
 * parent handling are unchanged.
 */

type Target =
  | { kind: "channel"; channel: string; label: string }
  | { kind: "video"; video: string; label: string }
  | { kind: "clip"; clip: string; label: string };

const HISTORY_KEY = "webos.twitch.history.v1";
const FAVS_KEY = "webos.twitch.favs.v1";
const MEMOS_KEY = "webos.twitch.memos.v1";
const LAST_KEY = "webos.twitch.last.v1";
const MUTE_KEY = "webos.twitch.muteDefault.v1";

type Tab = "player" | "favs" | "history";

/** Parse a pasted Twitch URL or bare channel name; null if invalid. */
function parseTwitchInput(raw: string): Target | null {
  const s = raw.trim();
  const clip = s.match(/twitch\.tv\/[A-Za-z0-9_]+\/clip\/([A-Za-z0-9_-]+)/) ??
    s.match(/clips\.twitch\.tv\/([A-Za-z0-9_-]+)/);
  if (clip) return { kind: "clip", clip: clip[1], label: s };
  const vod = s.match(/twitch\.tv\/videos\/(\d+)/);
  if (vod) return { kind: "video", video: vod[1], label: s };
  const chan = s.match(/twitch\.tv\/([A-Za-z0-9_]{3,25})\/?(?:[?#].*)?$/);
  if (chan) return { kind: "channel", channel: chan[1].toLowerCase(), label: chan[1] };
  if (/^[A-Za-z0-9_]{3,25}$/.test(s)) return { kind: "channel", channel: s.toLowerCase(), label: s };
  return null;
}

function targetKey(x: Target): string {
  return x.kind === "channel" ? `c:${x.channel}` : x.kind === "video" ? `v:${x.video}` : `k:${x.clip}`;
}
function targetUrl(x: Target): string {
  return x.kind === "channel"
    ? `https://www.twitch.tv/${x.channel}`
    : x.kind === "video"
      ? `https://www.twitch.tv/videos/${x.video}`
      : `https://clips.twitch.tv/${x.clip}`;
}

function loadTargets(key: string): Target[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as Target[];
    return Array.isArray(arr) ? arr.filter((x) => x && x.kind && x.label) : [];
  } catch {
    return [];
  }
}
function saveTargets(key: string, items: Target[]) {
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

export default function TwitchApp() {
  const phone = usePhoneLayout();
  const [current, setCurrent] = useState<Target | null>(() => loadTargets(LAST_KEY)[0] ?? null);
  const [second, setSecond] = useState<Target | null>(null);
  const [multi, setMulti] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Target[]>(() => loadTargets(HISTORY_KEY));
  const [favs, setFavs] = useState<Target[]>(() => loadTargets(FAVS_KEY));
  const [memos, setMemos] = useState<Record<string, string>>(loadMemos);
  const [tab, setTab] = useState<Tab>("player");
  const [favSort, setFavSort] = useState<"added" | "name">("added");
  const [histFilter, setHistFilter] = useState<string>("all");
  const [muteDefault, setMuteDefault] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MUTE_KEY) !== "sound";
    } catch {
      return true;
    }
  });
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");

  const parent = useMemo(() => {
    try {
      return window.location.hostname;
    } catch {
      return "web-os-8z3.pages.dev";
    }
  }, []);

  const open = useCallback((target: Target) => {
    setCurrent(target);
    setError(null);
    saveTargets(LAST_KEY, [target]);
    setHistory((prev) => {
      const next = [target, ...prev.filter((x) => targetKey(x) !== targetKey(target))].slice(0, 30);
      saveTargets(HISTORY_KEY, next);
      return next;
    });
  }, []);

  const submit = useCallback(() => {
    const target = parseTwitchInput(input);
    if (!target) {
      setError(t("チャンネル名かTwitchのURLとして読み取れませんでした。"));
      return;
    }
    setInput("");
    open(target);
  }, [input, open]);

  const toggleFav = useCallback((target: Target) => {
    setFavs((prev) => {
      const has = prev.some((x) => targetKey(x) === targetKey(target));
      const next = has ? prev.filter((x) => targetKey(x) !== targetKey(target)) : [target, ...prev];
      saveTargets(FAVS_KEY, next);
      return next;
    });
  }, []);
  const isFav = useCallback(
    (target: Target) => favs.some((x) => targetKey(x) === targetKey(target)),
    [favs],
  );

  const embedFor = useCallback(
    (target: Target) =>
      target.kind === "channel"
        ? `https://player.twitch.tv/?channel=${encodeURIComponent(target.channel)}&parent=${parent}&muted=${muteDefault}`
        : target.kind === "video"
          ? `https://player.twitch.tv/?video=${encodeURIComponent(target.video)}&parent=${parent}&muted=${muteDefault}`
          : `https://clips.twitch.tv/embed?clip=${encodeURIComponent(target.clip)}&parent=${parent}&muted=${muteDefault}`,
    [muteDefault, parent],
  );

  const sortedFavs = useMemo(() => {
    if (favSort === "name") return [...favs].sort((a, b) => a.label.localeCompare(b.label));
    return favs;
  }, [favs, favSort]);
  const filteredHistory = useMemo(
    () => (histFilter === "all" ? history : history.filter((x) => x.kind === histFilter)),
    [histFilter, history],
  );

  const exportFavs = useCallback(() => {
    const blob = new Blob([JSON.stringify(favs, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "twitch-favorites.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, [favs]);
  const importFavs = useCallback(() => {
    try {
      const arr = JSON.parse(importText) as Target[];
      if (!Array.isArray(arr)) throw new Error("not array");
      const valid = arr.filter((x) => x && x.kind && x.label);
      setFavs((prev) => {
        const seen = new Set(prev.map(targetKey));
        const next = [...prev, ...valid.filter((x) => !seen.has(targetKey(x)))];
        saveTargets(FAVS_KEY, next);
        return next;
      });
      setImportText("");
      setImportMsg(t("取り込みました"));
    } catch {
      setImportMsg(t("読み取れませんでした。書き出したJSONを貼ってください。"));
    }
  }, [importText]);

  const player = (target: Target | null, label: string) =>
    target ? (
      <iframe
        key={`${label}-${embedFor(target)}`}
        ref={(el) => {
          if (!el) return;
          // COEP: credentialless shell — set the attribute BEFORE
          // assigning src, never as a JSX prop (YouTube pattern).
          el.setAttribute("credentialless", "");
          const src = embedFor(target);
          if (el.getAttribute("src") !== src) el.src = src;
        }}
        title={`Twitch embed player ${label}`}
        className="absolute inset-0 h-full w-full"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
      />
    ) : (
      <div className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-500">
        {t("チャンネル名を入れて「視聴する」を押すと、ライブ配信や動画がここで再生されます。配信が終わっているチャンネルはオフライン表示になります。")}
      </div>
    );

  const targetRow = (target: Target) => (
    <div key={targetKey(target)} className="flex items-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-900 px-3 py-2">
      <button
        onClick={() => {
          open(target);
          setTab("player");
        }}
        className="min-w-0 flex-1 text-left"
        title={target.label}
      >
        <span className="block truncate text-sm text-slate-800 dark:text-slate-100">{target.label}</span>
        <span className="block text-[11px] text-slate-500">
          {target.kind === "channel" ? t("ライブ") : target.kind === "video" ? t("動画") : t("クリップ")}
          {memos[targetKey(target)] ? ` ・ ${memos[targetKey(target)]}` : ""}
        </span>
      </button>
      <button
        onClick={() => toggleFav(target)}
        className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs hover:bg-slate-700"
        title={t("お気に入り")}
      >
        {<LucideGlyph name="star" size={16} color={isFav(target) ? "#f59e0b" : "#94a3b8"} />}
      </button>
      <button
        onClick={() => {
          setSecond(target);
          setMulti(true);
          setTab("player");
        }}
        className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-700"
        title={t("2画面目で開く")}
      >
        {t("2画面")}
      </button>
    </div>
  );

  const tabs: { id: Tab; label: string }[] = [
    { id: "player", label: t("プレイヤー") },
    { id: "favs", label: t("お気に入り") },
    { id: "history", label: t("履歴") },
  ];

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-800 dark:text-slate-100">
      <div className="border-b border-slate-200 dark:border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <LucideGlyph name="clapperboard" size={16} />
          <span className="text-sm font-semibold">Twitch</span>
          <span className="rounded-full bg-purple-900/70 px-2 py-0.5 text-[11px] text-purple-200">
            {t("公式埋め込みプレイヤー")}
          </span>
          <span className="flex-1" />
          <div className="flex gap-1">
            {tabs.map((x) => (
              <button
                key={x.id}
                onClick={() => setTab(x.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] ${
                  tab === x.id ? "bg-purple-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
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
              {t("登録なしで使える公式の埋め込みプレイヤーです。チャンネル名や動画・クリップのURLを入れると視聴できます。検索とカテゴリ巡回はClient IDの登録が必要なため、まだ使えません。")}
            </p>
            <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : "flex-row"}`}>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submit();
                }}
                placeholder={t("チャンネル名、またはTwitchのURLを貼り付け")}
                aria-label={t("チャンネル名、またはTwitchのURLを貼り付け")}
                className="min-w-0 flex-1 rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-purple-600 focus:ring-2"
              />
              <button
                onClick={submit}
                className="rounded-full bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500"
              >
                {t("視聴する")}
              </button>
            </div>
            {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
            {current && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="max-w-56 truncate text-slate-500 dark:text-slate-400" title={current.label}>
                  {t("視聴中：")} {current.label}
                </span>
                <button
                  onClick={() => toggleFav(current)}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {isFav(current) ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}
                </button>
                <button
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(targetUrl(current))
                      .then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      })
                      .catch(() => {});
                  }}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {copied ? t("コピーしました") : t("リンクをコピー")}
                </button>
                <button
                  onClick={() => setMulti((v) => !v)}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {multi ? t("1画面に戻す") : t("2画面で見る")}
                </button>
                <button
                  onClick={() => {
                    const v = !muteDefault;
                    setMuteDefault(v);
                    try {
                      localStorage.setItem(MUTE_KEY, v ? "mute" : "sound");
                    } catch {
                      /* ignore */
                    }
                  }}
                  className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-700"
                >
                  {muteDefault ? t("開くときはミュート") : t("開くときは音あり")}
                </button>
              </div>
            )}
            {current && (
              <input
                value={memos[targetKey(current)] ?? ""}
                onChange={(e) => {
                  const next = { ...memos, [targetKey(current)]: e.target.value };
                  setMemos(next);
                  try {
                    localStorage.setItem(MEMOS_KEY, JSON.stringify(next));
                  } catch {
                    /* ignore */
                  }
                }}
                placeholder={t("このチャンネル・動画のメモ")}
                aria-label={t("このチャンネル・動画のメモ")}
                className="mt-2 w-full rounded-full bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none ring-purple-600 focus:ring-2"
              />
            )}
          </>
        )}
      </div>

      {tab === "player" && (
        <div className={`relative min-h-0 flex-1 bg-black ${multi && !phone ? "grid grid-cols-2" : ""}`}>
          <div className="relative h-full">{player(current, "main")}</div>
          {multi && (
            <div className={`relative ${phone ? "absolute inset-x-0 bottom-0 h-2/5 border-t border-slate-300 dark:border-slate-700" : "h-full border-l border-slate-300 dark:border-slate-700"}`}>
              {second ? (
                player(second, "sub")
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500">
                  {t("お気に入りや履歴の「2画面」ボタンで、ここにもう1つ開けます。")}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab !== "player" && (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {tab === "favs" && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("{count}件", { count: favs.length })}</span>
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
              {sortedFavs.map((x) => targetRow(x))}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 p-3">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t("お気に入りを取り込む")}</div>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  className="mt-2 h-20 w-full resize-none rounded-xl bg-slate-950 p-2 text-xs text-slate-800 dark:text-slate-100 outline-none ring-purple-600 focus:ring-2"
                  placeholder={t("書き出したJSONを貼り付け")}
                  aria-label={t("書き出したJSONを貼り付け")}
                />
                <div className="mt-2 flex items-center gap-2">
                  <button
                    onClick={importFavs}
                    className="rounded-full bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-500"
                  >
                    {t("取り込む")}
                  </button>
                  {importMsg && <span className="text-[11px] text-slate-500 dark:text-slate-400">{importMsg}</span>}
                </div>
              </div>
            </>
          )}
          {tab === "history" && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  ["all", t("すべて")],
                  ["channel", t("ライブ")],
                  ["video", t("動画")],
                  ["clip", t("クリップ")],
                ].map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => setHistFilter(v)}
                    className={`rounded-full px-2.5 py-1 text-[11px] ${
                      histFilter === v ? "bg-purple-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <span className="flex-1" />
                <button
                  onClick={() => {
                    setHistory([]);
                    saveTargets(HISTORY_KEY, []);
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
                <div key={targetKey(x)} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">{targetRow(x)}</div>
                  <button
                    onClick={() => {
                      const next = history.filter((h) => targetKey(h) !== targetKey(x));
                      setHistory(next);
                      saveTargets(HISTORY_KEY, next);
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
