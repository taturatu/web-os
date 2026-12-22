import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import AppIcon, { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";

import { getLang, t } from "../lib/i18n";
import { isDevMode } from "../lib/devMode";
import "./i18n/GitHubApp";
import { I18nText } from "../components/I18nText";
/**
 * GitHub — a REAL app (2026-11-26 policy change): built on the
 * official GitHub REST API, called directly from the browser. No
 * Ultraviolet/Wisp proxy, no API key, no OAuth. Unauthenticated
 * limits apply (search 10/min, core 60/hour per IP); the user may
 * optionally paste a personal access token (stored only in this
 * browser's localStorage) to raise them.
 *
 * Scope: public data — repository / user search, trending repos,
 * repo detail (README rendered by the API, file browsing, open
 * issues) and user profiles. Login-only actions (star, comment,
 * push…) stay on github.com via the "GitHubで開く" links.
 */

const API = "https://api.github.com";
const TOKEN_KEY = "webos.githubToken";

/* ---------------- API layer ---------------- */

interface GhError extends Error {
  status?: number;
  rateLimitReset?: number;
}

function ghToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

async function gh<T>(path: string, accept = "application/vnd.github+json"): Promise<T> {
  const headers: Record<string, string> = {
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = ghToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { headers });
  if (!res.ok) {
    const err: GhError = new Error(`GitHub API ${res.status}`);
    err.status = res.status;
    const remaining = res.headers.get("X-RateLimit-Remaining");
    const reset = res.headers.get("X-RateLimit-Reset");
    if (remaining === "0" && reset) err.rateLimitReset = Number(reset) * 1000;
    throw err;
  }
  return (await res.json()) as T;
}

async function ghText(path: string, accept: string): Promise<string> {
  const headers: Record<string, string> = { Accept: accept };
  const token = ghToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return res.text();
}

/* ---------------- Types ---------------- */

interface RepoItem {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string; avatar_url: string };
  description: string | null;
  html_url: string;
  stargazers_count: number;
  forks_count: number;
  watchers_count: number;
  /** Real watcher count (only in the repo-detail payload; the
   *  legacy watchers_count field is an alias of stargazers_count). */
  subscribers_count?: number;
  open_issues_count: number;
  language: string | null;
  topics?: string[];
  license: { name: string } | null;
  updated_at: string;
  created_at: string;
  default_branch: string;
  homepage: string | null;
}

interface UserItem {
  id: number;
  login: string;
  avatar_url: string;
  html_url: string;
  type: string;
}

interface UserDetail extends UserItem {
  name: string | null;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  followers: number;
  following: number;
  public_repos: number;
  created_at: string;
}

interface ContentItem {
  name: string;
  path: string;
  type: "file" | "dir" | string;
  size: number;
  download_url: string | null;
}

interface FileContent {
  name: string;
  size: number;
  content?: string;
  encoding?: string;
}

interface IssueItem {
  id: number;
  number: number;
  title: string;
  state: string;
  user: { login: string; avatar_url: string };
  labels: { name: string; color: string }[];
  comments: number;
  created_at: string;
  html_url: string;
  pull_request?: unknown;
}

interface RateLimit {
  resources: {
    core: { limit: number; remaining: number; reset: number };
    search: { limit: number; remaining: number; reset: number };
  };
}

type View =
  | { kind: "home" }
  | { kind: "repo"; owner: string; repo: string }
  | { kind: "user"; login: string };

/* ---------------- Small helpers ---------------- */

function fmtNum(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const days = Math.floor(diff / 86400000);
  if (days <= 0) return t("今日");
  if (days === 1) return t("昨日");
  if (days < 30) return t("{days}日前", { "days": days });
  if (days < 365) return t("{months}か月前", { "months": Math.floor(days / 30) });
  return t("{years}年前", { "years": Math.floor(days / 365) });
}

function decodeBase64Utf8(b64: string): string {  const bin = atob(b64.replace(/\n/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/* ---- B11: on-device stars / recents / searches / memos / watch --- */
const GH_STARS_KEY = "webos.github.stars.v1";
const GH_RECENT_KEY = "webos.github.recentRepos.v1";
const GH_SEARCHES_KEY = "webos.github.searches.v1";
const GH_MEMOS_KEY = "webos.github.memos.v1";
const GH_WATCH_KEY = "webos.github.watchUsers.v1";
const GH_README_FONT_KEY = "webos.github.readmeFont.v1";

function loadStrList(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : [];
  } catch {
    return [];
  }
}
function saveStrList(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
function toggleInList(key: string, value: string): string[] {
  const cur = loadStrList(key);
  const next = cur.includes(value) ? cur.filter((x) => x !== value) : [value, ...cur];
  saveStrList(key, next.slice(0, 100));
  return next.slice(0, 100);
}
function pushRecent(key: string, value: string, cap = 20): string[] {
  const next = [value, ...loadStrList(key).filter((x) => x !== value)].slice(0, cap);
  saveStrList(key, next);
  return next;
}

function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error as GhError;
  const isRate = e?.rateLimitReset !== undefined || e?.status === 403;
  return (
    <div className="mx-auto my-8 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
      {isRate ? (
        <>
          {t("GitHub API のレート制限に達しました")}{e?.rateLimitReset
            ? t("（{time} 頃に回復）", { "time": new Date(e.rateLimitReset).toLocaleTimeString(getLang()) })
            : ""}
          {t("。未ログイン時は検索10回/分・全体60回/時までです。少し待つか、設定から Personal Access Token を入れると上限が上がります。")}</>
      ) : (
        <>{t("読み込みに失敗しました")}{isDevMode() && e?.message ? `（${e.message}）` : ""}</>
      )}
      {onRetry && (
        <div>
          <button
            className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
            onClick={onRetry}
          >
            {t("再試行")}</button>
        </div>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
      {t("読み込み中…")}</div>
  );
}

/* ---------------- Repo / user cards ---------------- */

function RepoCard({
  repo,
  onOpen,
  starred,
  onToggleStar,
}: {
  repo: RepoItem;
  onOpen: (r: RepoItem) => void;
  starred?: boolean;
  onToggleStar?: (r: RepoItem) => void;
}) {
  return (
    <div className="relative">
      <button
        className="block w-full rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5 text-left hover:border-sky-700 hover:bg-slate-100 dark:bg-slate-800"
        onClick={() => onOpen(repo)}
      >
        <span className="flex items-center gap-2">
          <img src={repo.owner.avatar_url} alt="" className="h-5 w-5 rounded-full" loading="lazy" />
          <span className="truncate font-semibold text-sky-300">{repo.full_name}</span>
        </span>
        {repo.description && (
          <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-slate-600 dark:text-slate-300">
            {repo.description}
          </span>
        )}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          {repo.language && <span>● {repo.language}</span>}
          <span className="inline-flex items-center gap-1"><LucideGlyph name="star" size={12} color="#f59e0b" /> {fmtNum(repo.stargazers_count)}</span>
          <span>⑂ {fmtNum(repo.forks_count)}</span>
          <span>{t("更新")}{fmtDate(repo.updated_at)}</span>
        </span>
      </button>
      {onToggleStar && (
        <button
          className={`absolute right-2 top-2 rounded-full px-2 py-1 text-xs ${starred ? "bg-amber-500 text-white" : "bg-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-600"}`}
          onClick={() => onToggleStar(repo)}
          title={t("お気に入り")}
        >
          {<LucideGlyph name="star" size={16} color={starred ? "#f59e0b" : "#94a3b8"} />}
        </button>
      )}
    </div>
  );
}

function UserCard({ user, onOpen }: { user: UserItem; onOpen: (u: UserItem) => void }) {
  return (
    <button
      className="flex w-full items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5 text-left hover:border-sky-700 hover:bg-slate-100 dark:bg-slate-800"
      onClick={() => onOpen(user)}
    >
      <img src={user.avatar_url} alt="" className="h-9 w-9 rounded-full" loading="lazy" />
      <span>
        <span className="block font-semibold text-sky-300">{user.login}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{user.type}</span>
      </span>
    </button>
  );
}

/* ---------------- Home (search + trending) ---------------- */

const TREND_LANGS = ["", "JavaScript", "TypeScript", "Python", "Go", "Rust", "Java", "Swift", "Kotlin"] as const;

interface HomeState {
  query: string;
  mode: "repos" | "users";
  sort: "stars" | "forks" | "updated" | "";
  results: (RepoItem | UserItem)[] | null;
  trendLang: string;
  trending: RepoItem[] | null;
}

function HomeView({
  state,
  setState,
  openRepo,
  openUser,
}: {
  state: HomeState;
  setState: (s: HomeState) => void;
  openRepo: (r: RepoItem) => void;
  openUser: (u: UserItem) => void;
}) {
  const phone = usePhoneLayout();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [trendBusy, setTrendBusy] = useState(false);
  const [trendError, setTrendError] = useState<unknown>(null);
  /* B11: local stars / recents / searches / watch list / period. */
  const [stars, setStars] = useState<string[]>(() => loadStrList(GH_STARS_KEY));
  const [recentRepos, setRecentRepos] = useState<string[]>(() => loadStrList(GH_RECENT_KEY));
  const [searches, setSearches] = useState<{ q: string; mode: string }[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(GH_SEARCHES_KEY) ?? "[]") as { q: string; mode: string }[];
      return Array.isArray(v) ? v.filter((x) => x && x.q) : [];
    } catch {
      return [];
    }
  });
  const [watchUsers, setWatchUsers] = useState<string[]>(() => loadStrList(GH_WATCH_KEY));
  const [period, setPeriod] = useState<1 | 7 | 30>(30);
  const [homeSection, setHomeSection] = useState<"trend" | "stars" | "recent">("trend");

  const toggleStar = useCallback((r: RepoItem) => {
    setStars(toggleInList(GH_STARS_KEY, r.full_name));
  }, []);

  const loadTrending = useCallback(
    async (lang: string, days?: number) => {
      setTrendBusy(true);
      setTrendError(null);
      try {
        const since = new Date(Date.now() - (days ?? period) * 86400000).toISOString().slice(0, 10);
        const q = encodeURIComponent(
          `created:>${since}${lang ? ` language:${lang}` : ""}`,
        );
        const data = await gh<{ items: RepoItem[] }>(
          `/search/repositories?q=${q}&sort=stars&order=desc&per_page=${phone ? 15 : 20}`,
        );
        setState({ ...state, trendLang: lang, trending: data.items });
      } catch (e) {
        setTrendError(e);
      } finally {
        setTrendBusy(false);
      }
    },
    // state is read for the spread; loadTrending is re-created per render anyway
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phone, state.trendLang, period],
  );

  useEffect(() => {
    if (state.trending === null && !trendBusy && !trendError) {
      void loadTrending(state.trendLang);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = async () => {
    const q = state.query.trim();
    if (!q) return;
    setBusy(true);
    setError(null);
    setSearches((prev) => {
      const next = [
        { q, mode: state.mode },
        ...prev.filter((s) => !(s.q === q && s.mode === state.mode)),
      ].slice(0, 20);
      try {
        localStorage.setItem(GH_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    try {
      if (state.mode === "repos") {
        const sortPart = state.sort ? `&sort=${state.sort}&order=desc` : "";
        const data = await gh<{ items: RepoItem[] }>(
          `/search/repositories?q=${encodeURIComponent(q)}&per_page=30${sortPart}`,
        );
        setState({ ...state, results: data.items });
      } else {
        const data = await gh<{ items: UserItem[] }>(
          `/search/users?q=${encodeURIComponent(q)}&per_page=30`,
        );
        setState({ ...state, results: data.items });
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-3">
      <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
        <div className="flex overflow-hidden rounded-lg border border-slate-600 text-sm">
          {(["repos", "users"] as const).map((m) => (
            <button
              key={m}
              className={`px-3 py-2 ${state.mode === m ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              onClick={() => setState({ ...state, mode: m, results: null })}
            >
              {m === "repos" ? t("リポジトリ") : t("ユーザー")}
            </button>
          ))}
        </div>
        <input
          value={state.query}
          onChange={(e) => setState({ ...state, query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") void runSearch();
          }}
          placeholder={state.mode === "repos" ? t("リポジトリを検索（例: tetris language:rust）") : t("ユーザーを検索")}
          className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-slate-800 dark:text-slate-100 placeholder:text-slate-500"
        />
        <button
          className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          onClick={() => void runSearch()}
          disabled={busy}
        >
          {t("検索")}</button>
      </div>
      {state.mode === "repos" && (
        <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{t("並び替え:")}</span>
          {(
            [
              ["", t("関連度")],
              ["stars", t("スター")],
              ["forks", t("フォーク")],
              ["updated", t("更新日")],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              className={`rounded-full px-2.5 py-1 ${state.sort === v ? "bg-slate-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              onClick={() => setState({ ...state, sort: v })}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {busy ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} onRetry={() => void runSearch()} />
      ) : state.results !== null ? (
        <div className="mt-3 flex flex-col gap-2">
          {state.results.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{t("見つかりませんでした")}</div>
          )}
          {state.mode === "repos"
            ? (state.results as RepoItem[]).map((r) => (
                <RepoCard key={r.id} repo={r} onOpen={openRepo} starred={stars.includes(r.full_name)} onToggleStar={toggleStar} />
              ))
            : (state.results as UserItem[]).map((u) => <UserCard key={u.id} user={u} onOpen={openUser} />)}
        </div>
      ) : (
        <>
          {searches.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">{t("検索履歴")}</span>
              {searches.slice(0, 8).map((s, i) => (
                <span key={`${s.q}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 py-1 pl-2.5 pr-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <button
                    onClick={() => {
                      setState({ ...state, query: s.q, mode: s.mode as "repos" | "users", results: null });
                    }}
                  >
                    {s.q}
                  </button>
                  <button
                    className="rounded-full px-1 text-slate-500 hover:text-slate-700 dark:text-slate-200"
                    onClick={() => {
                      const next = searches.filter((_, j) => j !== i);
                      setSearches(next);
                      try {
                        localStorage.setItem(GH_SEARCHES_KEY, JSON.stringify(next));
                      } catch {
                        /* ignore */
                      }
                    }}
                    title={t("削除")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="mt-4 flex gap-1.5">
            {(
              [
                ["trend", t("トレンド")],
                ["stars", t("お気に入り")],
                ["recent", t("最近見たもの")],
              ] as ["trend" | "stars" | "recent", string][]
            ).map(([v, label]) => (
              <button
                key={v}
                onClick={() => setHomeSection(v)}
                className={`rounded-full px-3 py-1.5 text-xs ${homeSection === v ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-700"}`}
              >
                {label}
                {v === "stars" && stars.length > 0 ? ` (${stars.length})` : ""}
              </button>
            ))}
          </div>
          {homeSection === "stars" && (
            <div className="mt-3 flex flex-col gap-1.5">
              {stars.length === 0 && (
                <p className="py-6 text-center text-sm text-slate-500">{t("お気に入りはまだありません。")}</p>
              )}
              {stars.map((fullName) => (
                <div key={fullName} className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5">
                  <button
                    className="min-w-0 flex-1 truncate text-left font-semibold text-sky-300"
                    onClick={() => openRepo({ full_name: fullName } as RepoItem)}
                  >
                    {fullName}
                  </button>
                  <button
                    className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-600"
                    onClick={() => setStars(toggleInList(GH_STARS_KEY, fullName))}
                    title={t("削除")}
                  >
                    <LucideGlyph name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {homeSection === "recent" && (
            <div className="mt-3 flex flex-col gap-1.5">
              {recentRepos.length === 0 && (
                <p className="py-6 text-center text-sm text-slate-500">{t("最近見たリポジトリはありません。")}</p>
              )}
              {recentRepos.map((fullName) => (
                <button
                  key={fullName}
                  className="truncate rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5 text-left font-semibold text-sky-300 hover:border-sky-700"
                  onClick={() => openRepo({ full_name: fullName } as RepoItem)}
                >
                  {fullName}
                </button>
              ))}
              {watchUsers.length > 0 && (
                <>
                  <h3 className="mb-1 mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">{t("ウォッチ中のユーザー")}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {watchUsers.map((login) => (
                      <span key={login} className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 py-1 pl-3 pr-1.5 text-xs text-slate-700 dark:text-slate-200">
                        <button onClick={() => openUser({ login } as UserItem)}>@{login}</button>
                        <button
                          className="rounded-full px-1 text-slate-500 hover:text-slate-700 dark:text-slate-200"
                          onClick={() => setWatchUsers(toggleInList(GH_WATCH_KEY, login))}
                          title={t("削除")}
                        >
                          <LucideGlyph name="x" size={14} />
                        </button>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {homeSection === "trend" && (
          <>
          <div className="mt-5 mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">{<I18nText jp={"トレンド（最近作られた人気リポジトリ）"} />}</h2>
            <span className="flex-1" />
            {([1, 7, 30] as const).map((d) => (
              <button
                key={d}
                className={`rounded-full px-2.5 py-1 text-[11px] ${period === d ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                onClick={() => {
                  setPeriod(d);
                  void loadTrending(state.trendLang, d);
                }}
              >
                {d === 1 ? t("24時間") : d === 7 ? t("7日間") : t("30日間")}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {TREND_LANGS.map((l) => (
              <button
                key={l || "all"}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${state.trendLang === l ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                onClick={() => void loadTrending(l)}
              >
                {l || t("すべての言語")}
              </button>
            ))}
          </div>
          {trendBusy ? (
            <Loading />
          ) : trendError ? (
            <ErrorBox error={trendError} onRetry={() => void loadTrending(state.trendLang)} />
          ) : (
            <div className="mt-2 flex flex-col gap-2">
              {(state.trending ?? []).map((r) => (
                <RepoCard key={r.id} repo={r} onOpen={openRepo} starred={stars.includes(r.full_name)} onToggleStar={toggleStar} />
              ))}
            </div>
          )}
          </>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- Repo detail ---------------- */

const README_CSS = `
.gh-readme { color: #e2e8f0; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
.gh-readme h1, .gh-readme h2, .gh-readme h3, .gh-readme h4 { color: #f1f5f9; font-weight: 700; margin: 1em 0 .5em; line-height: 1.3; }
.gh-readme h1 { font-size: 1.5em; border-bottom: 1px solid #334155; padding-bottom: .3em; }
.gh-readme h2 { font-size: 1.25em; border-bottom: 1px solid #334155; padding-bottom: .3em; }
.gh-readme h3 { font-size: 1.1em; }
.gh-readme p { margin: .6em 0; }
.gh-readme a { color: #38bdf8; text-decoration: none; }
.gh-readme a:hover { text-decoration: underline; }
.gh-readme code { background: #1e293b; border-radius: 4px; padding: .1em .35em; font-size: .88em; }
.gh-readme pre { background: #0f172a; border: 1px solid #1e293b; border-radius: 8px; padding: 10px; overflow-x: auto; }
.gh-readme pre code { background: transparent; padding: 0; }
.gh-readme ul, .gh-readme ol { margin: .6em 0 .6em 1.4em; }
.gh-readme ul { list-style: disc; } .gh-readme ol { list-style: decimal; }
.gh-readme blockquote { border-left: 3px solid #475569; color: #94a3b8; padding-left: 12px; margin: .6em 0; }
.gh-readme table { border-collapse: collapse; display: block; overflow-x: auto; margin: .6em 0; }
.gh-readme th, .gh-readme td { border: 1px solid #334155; padding: 4px 10px; }
.gh-readme img { max-width: 100%; }
.gh-readme hr { border-color: #334155; margin: 1em 0; }
`;

function RepoView({
  owner,
  repo,
  openRepo,
  openUser,
}: {
  owner: string;
  repo: string;
  openRepo: (fullName: string) => void;
  openUser: (login: string) => void;
}) {
  const phone = usePhoneLayout();
  const [info, setInfo] = useState<RepoItem | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<"readme" | "files" | "issues">("readme");
  const [readmeHtml, setReadmeHtml] = useState<string | null>(null);
  const [readmeError, setReadmeError] = useState(false);
  const [path, setPath] = useState("");
  const [contents, setContents] = useState<ContentItem[] | null>(null);
  const [fileText, setFileText] = useState<{ name: string; text: string } | null>(null);
  const [filesError, setFilesError] = useState<unknown>(null);
  const [issues, setIssues] = useState<IssueItem[] | null>(null);
  const [issuesError, setIssuesError] = useState<unknown>(null);
  /* B11: local star / memo / README font size / issue filter. */
  const [starred, setStarred] = useState<boolean>(() => loadStrList(GH_STARS_KEY).includes(`${owner}/${repo}`));
  const [memo, setMemo] = useState<string>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(GH_MEMOS_KEY) ?? "{}") as Record<string, string>;
      return v[`${owner}/${repo}`] ?? "";
    } catch {
      return "";
    }
  });
  const [readmeFont, setReadmeFont] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(GH_README_FONT_KEY));
      return v === 13 || v === 16 ? v : 14;
    } catch {
      return 14;
    }
  });
  const [issueState, setIssueState] = useState<"open" | "closed" | "all">("open");
  const [fileCopied, setFileCopied] = useState(false);
  /* Cycle3: local (client-side) filters — no extra API calls. */
  const [issueQuery, setIssueQuery] = useState("");
  const [issueType, setIssueType] = useState<"all" | "issue" | "pr">("all");
  const [fileFilter, setFileFilter] = useState("");

  const full = `${owner}/${repo}`;

  // B11: record this repo in the on-device recent list.
  useEffect(() => {
    pushRecent(GH_RECENT_KEY, full);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  useEffect(() => {
    let alive = true;
    setInfo(null);
    setError(null);
    setReadmeHtml(null);
    setReadmeError(false);
    setPath("");
    setContents(null);
    setFileText(null);
    setIssues(null);
    setTab("readme");
    gh<RepoItem>(`/repos/${full}`)
      .then((d) => {
        if (alive) setInfo(d);
      })
      .catch((e) => {
        if (alive) setError(e);
      });
    ghText(`/repos/${full}/readme`, "application/vnd.github.html")
      .then((html) => {
        if (alive) setReadmeHtml(html);
      })
      .catch(() => {
        if (alive) setReadmeError(true);
      });
    return () => {
      alive = false;
    };
  }, [full]);

  const loadDir = useCallback(
    async (p: string) => {
      setFilesError(null);
      setFileText(null);
      setFileFilter("");
      try {
        const data = await gh<ContentItem[] | FileContent>(
          `/repos/${full}/contents/${p}`,
        );
        if (Array.isArray(data)) {
          const sorted = [...data].sort((a, b) =>
            a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1,
          );
          setContents(sorted);
          setPath(p);
        } else if (data.content && data.encoding === "base64") {
          if (data.size > 300000) {
            setFilesError(new Error(t("ファイルが大きいためプレビューできません")));
          } else {
            setFileText({ name: data.name, text: decodeBase64Utf8(data.content) });
            setPath(p);
          }
        } else {
          setFilesError(new Error(t("このファイルはプレビューできません")));
        }
      } catch (e) {
        setFilesError(e);
      }
    },
    [full],
  );

  useEffect(() => {
    if (tab === "files" && contents === null && !fileText && !filesError) {
      void loadDir("");
    }
  }, [tab, contents, fileText, filesError, loadDir]);

  useEffect(() => {
    if (tab !== "issues") return;
    setIssues(null);
    setIssuesError(null);
    gh<IssueItem[]>(`/repos/${full}/issues?state=${issueState}&per_page=30`)
      .then(setIssues)
      .catch(setIssuesError);
  }, [tab, issueState, full]);

  // The API's rendered README keeps repo-local references relative
  // (img src="docs/…", href="/owner/repo/blob/…"), which would
  // resolve against the Web OS origin and break. Absolutize them:
  // images -> raw.githubusercontent, links -> github.com (the click
  // interceptor below then routes repo links back into the app).
  const displayReadme = useMemo(() => {
    if (readmeHtml === null) return null;
    const branch = info?.default_branch ?? "HEAD";
    return readmeHtml
      .replace(/src="(?!https?:|data:|\/\/)([^"]+)"/g,
        (_m, p: string) => `src="https://raw.githubusercontent.com/${full}/${branch}/${p.replace(/^\.\//, "")}"`)
      .replace(/href="\/(?!\/)([^"]*)"/g,
        (_m, p: string) => `href="https://github.com/${p}"`)
      .replace(/href="(?!https?:|#|mailto:|\/\/)([^"]+)"/g,
        (_m, p: string) => `href="https://github.com/${full}/blob/${branch}/${p.replace(/^\.\//, "")}"`);
  }, [readmeHtml, info, full]);

  const onReadmeClick = (e: ReactMouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#")) {
      e.preventDefault();
      return;
    }
    const m = href.match(/^https:\/\/github\.com\/([^/]+)\/([^/#?]+)\/?$/);
    if (m) {
      e.preventDefault();
      openRepo(`${m[1]}/${m[2]}`);
    } else if (href.startsWith("http")) {
      e.preventDefault();
      window.open(href, "_blank", "noopener");
    }
  };

  if (error) return <ErrorBox error={error} />;
  if (!info) return <Loading />;

  const crumbs = path ? path.split("/") : [];

  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-3">
      <style>{README_CSS}</style>
      <div className={`flex gap-3 ${phone ? "flex-col" : "flex-row items-start"}`}>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button onClick={() => openUser(info.owner.login)} className="shrink-0">
            <img src={info.owner.avatar_url} alt="" className="h-10 w-10 rounded-full" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-lg font-bold leading-tight text-slate-800 dark:text-slate-100">
              <button className="text-sky-300 hover:underline" onClick={() => openUser(info.owner.login)}>
                {info.owner.login}
              </button>
              <span className="text-slate-500"> / </span>
              <span>{info.name}</span>
            </div>
            {info.description && <div className="text-sm text-slate-600 dark:text-slate-300">{info.description}</div>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5">
          <button
            className={`rounded-lg px-3 py-2 text-sm ${starred ? "bg-amber-500 text-white hover:bg-amber-400" : "bg-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-600"}`}
            onClick={() => {
              toggleInList(GH_STARS_KEY, full);
              setStarred((v) => !v);
            }}
          >
            {starred ? <I18nText jp={"お気に入り済み"} /> : <I18nText jp={"お気に入り"} />}</button>
          <button
            className="rounded-lg bg-slate-700 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-600"
            onClick={() => {
              void navigator.clipboard?.writeText(info.html_url).catch(() => {});
            }}
          >
            {t("リンクをコピー")}</button>
          <a
            href={info.html_url}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-slate-700 px-3 py-2 text-center text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          >
            {<I18nText jp={"GitHubで開く"} />}</a>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-600 dark:text-slate-300">
        <span>{<I18nText jp={"スター"} />}{fmtNum(info.stargazers_count)}</span>
        <span>{t("⑂ フォーク")}{fmtNum(info.forks_count)}</span>
        <span>{<I18nText jp={"ウォッチ"} />}{fmtNum(info.subscribers_count ?? info.watchers_count)}</span>
        <span>● Issue {fmtNum(info.open_issues_count)}</span>
        {info.language && <span>{t("言語:")}{info.language}</span>}
        {info.license && <span>{info.license.name}</span>}
        <span>{t("更新")}{fmtDate(info.updated_at)}</span>
      </div>
      {info.topics && info.topics.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {info.topics.map((t) => (
            <span key={t} className="rounded-full bg-sky-950 px-2.5 py-0.5 text-xs text-sky-300">
              {t}
            </span>
          ))}
        </div>
      )}
      <input
        value={memo}
        onChange={(e) => {
          setMemo(e.target.value);
          try {
            const v = JSON.parse(localStorage.getItem(GH_MEMOS_KEY) ?? "{}") as Record<string, string>;
            v[full] = e.target.value;
            localStorage.setItem(GH_MEMOS_KEY, JSON.stringify(v));
          } catch {
            /* ignore */
          }
        }}
        placeholder={t("このリポジトリのメモ")}
        aria-label={t("このリポジトリのメモ")}
        className="mt-2.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
      />

      <div className="mt-4 flex gap-1 border-b border-slate-300 dark:border-slate-700 text-sm">
        {(
          [
            ["readme", "README", "book-open"],
            ["files", t("ファイル")],
            ["issues", `Issue (${fmtNum(info.open_issues_count)})`, "messages-square"],
          ] as const
        ).map(([v, label, glyph]) => (
          <button
            key={v}
            className={`px-3 py-2 ${tab === v ? "border-b-2 border-sky-400 font-semibold text-slate-800 dark:text-slate-100" : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-200"}`}
            onClick={() => setTab(v)}
          >
            <span className="inline-flex items-center gap-1.5">{glyph ? <LucideGlyph name={glyph} size={14} /> : null} {label}</span>
          </button>
        ))}
      </div>

      {tab === "readme" &&
        (readmeError ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{t("README はありません")}</div>
        ) : displayReadme === null ? (
          <Loading />
        ) : (
          <>
            <div className="flex items-center gap-1.5 pt-3 text-xs text-slate-500 dark:text-slate-400">
              <span>{t("READMEの文字")}</span>
              {[13, 14, 16].map((px) => (
                <button
                  key={px}
                  className={`rounded-full px-2.5 py-1 ${readmeFont === px ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                  onClick={() => {
                    setReadmeFont(px);
                    try {
                      localStorage.setItem(GH_README_FONT_KEY, String(px));
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  {px === 13 ? t("小") : px === 14 ? t("標準") : t("大")}
                </button>
              ))}
            </div>
            <div
              className="gh-readme py-3"
              style={{ fontSize: `${readmeFont}px` }}
              dangerouslySetInnerHTML={{ __html: displayReadme }}
              onClick={onReadmeClick}
            />
          </>
        ))}

      {tab === "files" && (
        <div className="py-3">
          <div className="mb-2 flex flex-wrap items-center gap-1 text-[13px] text-sky-300">
            <button className="hover:underline" onClick={() => void loadDir("")}>
              {info.name}
            </button>
            {crumbs.map((c, i) => {
              const p = crumbs.slice(0, i + 1).join("/");
              const isFile = fileText && i === crumbs.length - 1;
              return (
                <span key={p} className="flex items-center gap-1">
                  <span className="text-slate-500">/</span>
                  {isFile ? (
                    <span className="text-slate-700 dark:text-slate-200">{c}</span>
                  ) : (
                    <button className="hover:underline" onClick={() => void loadDir(p)}>
                      {c}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
          {filesError ? (
            <ErrorBox error={filesError} onRetry={() => void loadDir(path)} />
          ) : fileText ? (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{fileText.name}</span>
                <span className="flex-1" />
                <button
                  className="rounded bg-slate-700 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-600"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(fileText.text)
                      .then(() => {
                        setFileCopied(true);
                        window.setTimeout(() => setFileCopied(false), 1500);
                      })
                      .catch(() => {});
                  }}
                >
                  {fileCopied ? t("コピーしました") : t("ファイル内容をコピー")}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                {fileText.text}
              </pre>
            </div>
          ) : contents === null ? (
            <Loading />
          ) : (
            <>
            {contents.length > 1 && (
              <div className="mb-2 flex items-center gap-2">
                <input
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder={t("このフォルダ内を名前で絞り込み")}
                  aria-label={t("このフォルダ内を名前で絞り込み")}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
                />
                <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                  {contents.filter((c) => c.name.toLowerCase().includes(fileFilter.trim().toLowerCase())).length}
                  {" / "}
                  {contents.length}
                </span>
                {fileFilter && (
                  <button
                    className="shrink-0 rounded bg-slate-700 px-2 py-1 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-600"
                    onClick={() => setFileFilter("")}
                  >
                    {t("クリア")}
                  </button>
                )}
              </div>
            )}
            <div className="overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700">
              {path && (
                <button
                  className="block w-full bg-slate-100 dark:bg-slate-800 px-3 py-2 text-left text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-700"
                  onClick={() => void loadDir(path.split("/").slice(0, -1).join("/"))}
                >
                  <span className="inline-flex items-center gap-1.5"><LucideGlyph name="folder-open" size={14} /> ..</span>
                </button>
              )}
              {contents
                .filter((c) => c.name.toLowerCase().includes(fileFilter.trim().toLowerCase()))
                .map((c) => (
                <button
                  key={c.path}
                  className="flex w-full items-center gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-left text-sm hover:bg-slate-100 dark:bg-slate-800"
                  onClick={() => void loadDir(c.path)}
                >
                  <LucideGlyph name={c.type === "dir" ? "folder-open" : "file-text"} size={14} />
                  <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{c.name}</span>
                  {c.type !== "dir" && (
                    <span className="text-xs text-slate-500">{fmtNum(c.size)} B</span>
                  )}
                </button>
              ))}
              {fileFilter.trim() &&
                contents.filter((c) => c.name.toLowerCase().includes(fileFilter.trim().toLowerCase())).length === 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 px-3 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    {t("一致するファイルがありません")}
                  </div>
                )}
            </div>
            </>
          )}
        </div>
      )}

      {tab === "issues" && (
        <div className="flex items-center gap-1.5 pt-3 text-xs">
          {(
            [
              ["open", t("オープン")],
              ["closed", t("クローズ")],
              ["all", t("すべて")],
            ] as ["open" | "closed" | "all", string][]
          ).map(([v, label]) => (
            <button
              key={v}
              className={`rounded-full px-2.5 py-1 ${issueState === v ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              onClick={() => setIssueState(v)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === "issues" && issues !== null && !issuesError && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 text-xs">
          {(
            [
              ["all", t("すべて")],
              ["issue", t("Issueのみ")],
              ["pr", t("PRのみ")],
            ] as ["all" | "issue" | "pr", string][]
          ).map(([v, label]) => (
            <button
              key={v}
              className={`rounded-full px-2.5 py-1 ${issueType === v ? "bg-slate-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              onClick={() => setIssueType(v)}
            >
              {label}
            </button>
          ))}
          <input
            value={issueQuery}
            onChange={(e) => setIssueQuery(e.target.value)}
            placeholder={t("タイトル・ラベル・作成者で絞り込み")}
            aria-label={t("タイトル・ラベル・作成者で絞り込み")}
            className="min-w-40 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
          />
        </div>
      )}
      {tab === "issues" &&
        (issuesError ? (
          <ErrorBox error={issuesError} />
        ) : issues === null ? (
          <Loading />
        ) : (
          <div className="flex flex-col gap-2 py-3">
            {issues.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("Issue はありません")}</div>
            )}
            {issues.length > 0 &&
              issues.filter((it) => {
                if (issueType === "issue" && it.pull_request) return false;
                if (issueType === "pr" && !it.pull_request) return false;
                const q = issueQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  it.title.toLowerCase().includes(q) ||
                  it.user.login.toLowerCase().includes(q) ||
                  it.labels.some((l) => l.name.toLowerCase().includes(q))
                );
              }).length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("条件に合うIssueがありません")}</div>
              )}
            {issues
              .filter((it) => {
                if (issueType === "issue" && it.pull_request) return false;
                if (issueType === "pr" && !it.pull_request) return false;
                const q = issueQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  it.title.toLowerCase().includes(q) ||
                  it.user.login.toLowerCase().includes(q) ||
                  it.labels.some((l) => l.name.toLowerCase().includes(q))
                );
              })
              .map((it) => (
              <a
                key={it.id}
                href={it.html_url}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg border border-slate-700/80 bg-slate-100 dark:bg-slate-800/60 px-3 py-2.5 hover:border-sky-700"
              >
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">
                  {<LucideGlyph name={it.pull_request ? "git-compare" : "messages-square"} size={13} />} 
                  {it.title}
                  <span className="ml-2 text-xs text-slate-500">#{it.number}</span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>{it.user.login} {t("が")}{fmtDate(it.created_at)}{t("に作成")}</span>
                  <span>{t("コメント")}{it.comments}</span>
                  {it.labels.map((l) => (
                    <span
                      key={l.name}
                      className="rounded-full px-2 py-px"
                      style={{ backgroundColor: `#${l.color}33`, color: `#${l.color}` }}
                    >
                      {l.name}
                    </span>
                  ))}
                </span>
              </a>
            ))}
          </div>
        ))}
    </div>
  );
}

/* ---------------- User detail ---------------- */

function UserView({
  login,
  openRepo,
}: {
  login: string;
  openRepo: (fullName: string) => void;
}) {
  const [user, setUser] = useState<UserDetail | null>(null);
  const [repos, setRepos] = useState<RepoItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [watching, setWatching] = useState<boolean>(() => loadStrList(GH_WATCH_KEY).includes(login));
  const [stars, setStars] = useState<string[]>(() => loadStrList(GH_STARS_KEY));
  /* Cycle3: client-side re-sort of the already-fetched repo list. */
  const [repoSort, setRepoSort] = useState<"stars" | "updated" | "forks" | "name">("stars");
  const [repoLang, setRepoLang] = useState<string>("");

  const sortedRepos = useMemo(() => {
    if (!repos) return null;
    const filtered = repoLang ? repos.filter((r) => r.language === repoLang) : repos;
    const sorted = [...filtered];
    if (repoSort === "stars") sorted.sort((a, b) => b.stargazers_count - a.stargazers_count);
    else if (repoSort === "forks") sorted.sort((a, b) => b.forks_count - a.forks_count);
    else if (repoSort === "updated") sorted.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    else sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [repos, repoSort, repoLang]);

  const repoLangs = useMemo(() => {
    if (!repos) return [] as string[];
    return [...new Set(repos.map((r) => r.language).filter((l): l is string => !!l))].sort();
  }, [repos]);

  useEffect(() => {
    let alive = true;
    setUser(null);
    setRepos(null);
    setError(null);
    gh<UserDetail>(`/users/${login}`)
      .then((d) => alive && setUser(d))
      .catch((e) => alive && setError(e));
    gh<RepoItem[]>(`/users/${login}/repos?per_page=100&type=owner`)
      .then((d) => {
        if (alive) setRepos([...d].sort((a, b) => b.stargazers_count - a.stargazers_count));
      })
      .catch(() => alive && setRepos([]));
    return () => {
      alive = false;
    };
  }, [login]);

  if (error) return <ErrorBox error={error} />;
  if (!user) return <Loading />;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-3">
      <div className="flex items-start gap-3">
        <img src={user.avatar_url} alt="" className="h-16 w-16 rounded-full" />
        <div className="min-w-0">
          <div className="text-lg font-bold text-slate-800 dark:text-slate-100">{user.name ?? user.login}</div>
          <div className="text-sm text-slate-500 dark:text-slate-400">@{user.login} · {user.type}</div>
          {user.bio && <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{user.bio}</div>}
          <div className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] text-slate-500 dark:text-slate-400">
            <span>{t("フォロワー")}{fmtNum(user.followers)}</span>
            <span>{t("フォロー中")}{fmtNum(user.following)}</span>
            <span>{t("公開リポジトリ")}{fmtNum(user.public_repos)}</span>
            {user.location && <span className="inline-flex items-center gap-1"><LucideGlyph name="map-pin" size={12} /> {user.location}</span>}
            {user.company && <span>🏢 {user.company}</span>}
          </div>
          <button
            className={`mt-2 rounded-full px-3 py-1.5 text-xs ${watching ? "bg-sky-600 text-white hover:bg-sky-500" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-700"}`}
            onClick={() => {
              toggleInList(GH_WATCH_KEY, login);
              setWatching((v) => !v);
            }}
          >
            {watching ? t("ウォッチ中（ホームに表示）") : t("ウォッチリストに追加")}</button>
        </div>
      </div>
      <h3 className="mb-2 mt-5 text-sm font-bold text-slate-700 dark:text-slate-200">
        {t("リポジトリ")}
        {repos !== null ? ` (${sortedRepos?.length ?? 0}${repoLang || repoSort !== "stars" ? ` / ${repos.length}` : ""})` : ""}
      </h3>
      {repos !== null && repos.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{t("並び替え:")}</span>
          {(
            [
              ["stars", t("スター")],
              ["updated", t("更新日")],
              ["forks", t("フォーク")],
              ["name", t("名前順")],
            ] as ["stars" | "updated" | "forks" | "name", string][]
          ).map(([v, label]) => (
            <button
              key={v}
              className={`rounded-full px-2.5 py-1 ${repoSort === v ? "bg-sky-700 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
              onClick={() => setRepoSort(v)}
            >
              {label}
            </button>
          ))}
          {repoLangs.length > 1 && (
            <>
              <span className="ml-1 text-slate-500 dark:text-slate-400">{t("言語:")}</span>
              <select
                value={repoLang}
                onChange={(e) => setRepoLang(e.target.value)}
                aria-label={t("言語で絞り込み")}
                className="rounded-lg border border-slate-600 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="">{t("すべての言語")}</option>
                {repoLangs.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      )}
      {repos === null ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-2">
          {(sortedRepos ?? []).map((r) => (
            <RepoCard
              key={r.id}
              repo={r}
              onOpen={(repo) => openRepo(repo.full_name)}
              starred={stars.includes(r.full_name)}
              onToggleStar={(repo) => setStars(toggleInList(GH_STARS_KEY, repo.full_name))}
            />
          ))}
          {repos.length === 0 && (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{t("公開リポジトリはありません")}</div>
          )}
          {repos.length > 0 && (sortedRepos ?? []).length === 0 && (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{t("条件に合うリポジトリがありません")}</div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Root ---------------- */

export default function GitHubApp() {
  const [stack, setStack] = useState<View[]>([{ kind: "home" }]);
  const [home, setHome] = useState<HomeState>({
    query: "",
    mode: "repos",
    sort: "",
    results: null,
    trendLang: "",
    trending: null,
  });
  const [rate, setRate] = useState<RateLimit | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const view = stack[stack.length - 1];
  const rateTimer = useRef<number | null>(null);

  const refreshRate = useCallback(() => {
    gh<RateLimit>("/rate_limit")
      .then(setRate)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshRate();
    rateTimer.current = window.setInterval(refreshRate, 60000);
    return () => {
      if (rateTimer.current) window.clearInterval(rateTimer.current);
    };
  }, [refreshRate]);

  const push = (v: View) => {
    setStack((s) => [...s, v]);
    refreshRate();
  };
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const openRepo = (fullName: string) => {
    const [owner, repo] = fullName.split("/");
    if (owner && repo) push({ kind: "repo", owner, repo });
  };
  const openUser = (login: string) => push({ kind: "user", login });

  const saveToken = () => {
    try {
      if (tokenInput.trim()) localStorage.setItem(TOKEN_KEY, tokenInput.trim());
      else localStorage.removeItem(TOKEN_KEY);
    } catch { /* ignore */ }
    setShowSettings(false);
    refreshRate();
  };

  return (
    <div className="flex h-full flex-col bg-[#0d1117] text-slate-700 dark:text-slate-200">
      <div className="flex items-center gap-2 border-b border-slate-700/80 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
        {stack.length > 1 ? (
          <button
            className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
            onClick={back}
          >
            {t("← 戻る")}</button>
        ) : (
          <AppIcon appId="github" size={17} />
        )}
        <span className="font-semibold text-slate-800 dark:text-slate-100">GitHub</span>
        <span className="hidden text-slate-500 md:inline">{t("実アプリ")}</span>
        <span className="flex-1" />
        {rate && isDevMode() && (
          <span
            className="hidden text-slate-500 dark:text-slate-400 sm:inline"
            title={t("検索 {rate.resources.search.remaining}/{rate.resources.search.limit} · 全体 {rate.resources.core.remaining}/{rate.resources.core.limit}", { "rate.resources.search.remaining": rate.resources.search.remaining, "rate.resources.search.limit": rate.resources.search.limit, "rate.resources.core.remaining": rate.resources.core.remaining, "rate.resources.core.limit": rate.resources.core.limit })}
          >
            {t("API残量 全体")}{rate.resources.core.remaining}{t("・検索")}{rate.resources.search.remaining}
          </span>
        )}
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={() => {
            setTokenInput(ghToken());
            setShowSettings((s) => !s);
          }}
          title={t("アクセストークン設定（任意）")}
        >
          {<I18nText jp={"トークン"} />}</button>
        <button
          className="rounded bg-slate-700 px-2 py-1 text-slate-800 dark:text-slate-100 hover:bg-slate-600"
          onClick={() => window.open("https://github.com/", "_blank", "noopener")}
          title={t("github.com を通常のタブで開く")}
        >
          {<I18nText jp={"公式サイト"} />}</button>
      </div>
      {showSettings && (
        <div className="border-b border-slate-700/80 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
            <span className="flex-1 min-w-52">
              {t("Personal Access Token（任意）: 未設定だと全体60回/時・検索10回/分の制限があります。 入れると上限が大幅に上がります。トークンはこの端末のブラウザ内にだけ保存されます。")}</span>
            <input
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="ghp_… / github_pat_…"
              className="min-w-52 flex-1 rounded border border-slate-600 bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-slate-800 dark:text-slate-100"
            />
            <button className="rounded bg-sky-600 px-3 py-1.5 text-white hover:bg-sky-500" onClick={saveToken}>
              {t("保存")}</button>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {view.kind === "home" && (
          <HomeView
            state={home}
            setState={setHome}
            openRepo={(r) => openRepo(r.full_name)}
            openUser={(u) => openUser(u.login)}
          />
        )}
        {view.kind === "repo" && (
          <RepoView
            key={`${view.owner}/${view.repo}`}
            owner={view.owner}
            repo={view.repo}
            openRepo={openRepo}
            openUser={openUser}
          />
        )}
        {view.kind === "user" && (
          <UserView key={view.login} login={view.login} openRepo={openRepo} />
        )}
      </div>
    </div>
  );
}
