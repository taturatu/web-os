import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LucideGlyph } from "./AppIcon";
import { setDevMode, tryEnableDevMode, useDevMode } from "../lib/devMode";
import {
  ensureRx,
  fetchFeedbackInbox,
  replyToFeedback,
  isRxOwner,
  type FeedbackInbox,
  type FeedbackInboxItem,
  type FeedbackInboxRating,
} from "../lib/rx";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";
import { classifyRelayError, relayErrorHeadline, type RelayErrorInfo } from "../lib/relayError";
import { OwnerActivationCard, useOwnerCert } from "./OwnerActivation";
import "../lib/i18n/developerPanel";

/**
 * Developer mode panel shown in Settings → 開発者 (main build only).
 *
 * 2026-12-29 redesign: the old bare input + flat list became a
 * glass card with an unlock form, a status banner and three tabs
 * (概要 / フィードバック / 評価) with search, copy, per-item
 * collapse, rating breakdown and empty/loading/error states.
 *
 * Behaviour is unchanged on purpose:
 *  - unlocking still goes through tryEnableDevMode(password)
 *    (SHA-256 check in lib/devMode; nothing about the passphrase
 *    or its storage changes here);
 *  - switching off still calls setDevMode(false);
 *  - the feedback inbox still loads with ensureRx() → isRxOwner()
 *    → fetchFeedbackInbox(), read-only, owner token only.
 */

type InboxState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "notOwner" }
  | { kind: "error" }
  | { kind: "loaded"; inbox: FeedbackInbox };

type TabId = "overview" | "feedback" | "ratings";

function fmtDate(ts?: number): string {
  return typeof ts === "number" && ts > 0 ? new Date(ts).toLocaleString() : "";
}

function itemPlain(it: FeedbackInboxItem): string {
  const head = [fmtDate(it.ts) || null, it.appId ? `(${it.appId})` : null]
    .filter(Boolean)
    .join(" ");
  return `${head ? `[${head}] ` : ""}${it.text ?? ""}`.trim();
}

function ratingPlain(r: FeedbackInboxRating): string {
  const head = [
    fmtDate(r.ts ?? r.at) || null,
    r.appId ? `(${r.appId})` : null,
    r.appVersion ? `v${r.appVersion}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return `${head ? `[${head}] ` : ""}★${r.score ?? "-"}${r.comment ? ` ${r.comment}` : ""}`.trim();
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/* ------------------------------ atoms ------------------------------ */

const CARD =
  "rounded-2xl bg-white/75 shadow-sm ring-1 ring-black/[0.06] backdrop-blur-xl dark:bg-white/[0.045] dark:ring-white/10";
const INPUT =
  "w-full rounded-xl bg-white/85 px-3 text-sm text-slate-800 outline-none ring-1 ring-black/10 placeholder:text-slate-400 focus:ring-2 focus:ring-amber-500 dark:bg-slate-900/60 dark:text-slate-100 dark:ring-white/15";
const BTN_GHOST =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/80 px-3 text-[12.5px] font-medium text-slate-700 ring-1 ring-black/10 transition hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white/[0.06] dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/[0.12]";
const BTN_PRIMARY =
  "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 text-sm font-semibold text-white shadow-sm shadow-amber-500/30 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";

function Stars({ score, size = 12 }: { score: number; size?: number }) {
  const rounded = Math.max(0, Math.min(5, Math.round(score)));
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <LucideGlyph
          key={i}
          name="star"
          size={size}
          className={i <= rounded ? "text-amber-500" : "text-slate-300 dark:text-slate-600"}
        />
      ))}
    </span>
  );
}

function StateCard({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={`flex flex-col items-center gap-2 px-4 py-8 text-center text-sm ${CARD}`}>
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-black/[0.05] text-slate-500 dark:bg-white/[0.07] dark:text-slate-300">
        <LucideGlyph name={icon} size={20} />
      </span>
      <p className="font-medium text-slate-700 dark:text-slate-200">{title}</p>
      {children}
    </div>
  );
}

function SkeletonList() {
  return (
    <div className="space-y-2" aria-label={t("読み込み中")} aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-[70px] animate-pulse rounded-xl bg-black/[0.05] dark:bg-white/[0.05]"
          style={{ animationDelay: `${i * 120}ms` }}
        />
      ))}
    </div>
  );
}

/* --------------------------- unlock card --------------------------- */

function UnlockCard() {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const enable = async () => {
    if (checking || !pw) return;
    setError(null);
    setChecking(true);
    const ok = await tryEnableDevMode(pw);
    setChecking(false);
    if (ok) {
      setPw("");
    } else {
      setError(t("パスワードが違います"));
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  };

  const perks: { icon: string; label: string; tint: string }[] = [
    { icon: "gauge", label: t("診断情報"), tint: "bg-sky-500/12 text-sky-600 dark:text-sky-300" },
    { icon: "triangle-alert", label: t("詳細エラー"), tint: "bg-rose-500/12 text-rose-600 dark:text-rose-300" },
    { icon: "messages-square", label: t("フィードバック確認"), tint: "bg-violet-500/12 text-violet-600 dark:text-violet-300" },
  ];

  return (
    <section className="mb-6">
      <div className={`relative overflow-hidden ${CARD}`}>
        {/* accent glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-amber-400/25 blur-3xl dark:bg-amber-400/15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-500/10"
        />
        <div className="relative p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-md shadow-amber-500/30">
              <LucideGlyph name="code" size={22} color="#fff" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                  {t("開発者モード")}
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/10 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-black/5 dark:text-slate-300 dark:ring-white/10">
                  <LucideGlyph name="lock-keyhole" size={11} />
                  {t("ロック中")}
                </span>
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                {t(
                  "パスフレーズを入力して解錠すると、診断情報・詳細なエラー・フィードバック一覧など開発者向けの情報が表示されます。",
                )}
              </p>
            </div>
          </div>

          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              void enable();
            }}
          >
            <label
              htmlFor="dev-mode-passphrase"
              className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              {t("パスフレーズ")}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500">
                  <LucideGlyph name="key-round" size={16} />
                </span>
                <input
                  id="dev-mode-passphrase"
                  ref={inputRef}
                  className={`${INPUT} h-10 pl-9 pr-10`}
                  type={show ? "text" : "password"}
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  placeholder={t("パスワード")}
                  autoComplete="off"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "dev-mode-error" : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? t("パスワードを隠す") : t("パスワードを表示")}
                  title={show ? t("パスワードを隠す") : t("パスワードを表示")}
                  className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-slate-500 transition hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <LucideGlyph name="eye" size={15} className={show ? "opacity-35" : ""} />
                </button>
              </div>
              <button type="submit" className={BTN_PRIMARY} disabled={checking || !pw}>
                {checking ? (
                  <LucideGlyph name="refresh-cw" size={15} className="animate-spin" />
                ) : (
                  <LucideGlyph name="shield-check" size={15} />
                )}
                {checking ? t("確認中…") : t("有効にする")}
              </button>
            </div>
            {error && (
              <div
                id="dev-mode-error"
                role="alert"
                className="mt-2.5 flex items-center gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-[13px] text-red-700 ring-1 ring-red-500/20 dark:text-red-300"
              >
                <LucideGlyph name="circle-alert" size={15} />
                {error}
              </div>
            )}
          </form>

          {/* M-3 (2026-12-31 handson): a viewport-based sm:grid-cols-3
              packed three tiles into the 304px content column of the
              560px Settings window, cutting off the right tile. Fit as
              many 150px tiles as really fit instead (responsive to the
              window width, not the viewport). */}
          <div className="mt-5 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
            {perks.map((p) => (
              <div
                key={p.label}
                className="flex items-center gap-2 rounded-xl bg-white/60 px-2.5 py-2 text-[12px] font-medium text-slate-700 ring-1 ring-black/[0.05] dark:bg-white/[0.04] dark:text-slate-200 dark:ring-white/[0.08]"
              >
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${p.tint}`}>
                  <LucideGlyph name={p.icon} size={14} />
                </span>
                <span className="truncate">{p.label}</span>
              </div>
            ))}
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t("パスフレーズは端末内で照合され、解錠状態はこの端末に記憶されます。")}
          </p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ tabs ------------------------------ */

function OverviewTab({
  state,
  onJump,
}: {
  state: InboxState;
  onJump: (tab: TabId) => void;
}) {
  const wm = useWindowManager();
  const [vp, setVp] = useState<{ w: number; h: number; dpr: number }>(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 0,
    h: typeof window !== "undefined" ? window.innerHeight : 0,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
  }));
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const onResize = () =>
      setVp({
        w: window.innerWidth,
        h: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      });
    const onNet = () => setOnline(navigator.onLine);
    window.addEventListener("resize", onResize);
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
    };
  }, []);

  const openConsole = () => {
    const app = appById("devconsole");
    wm.openWindow(app.id, appTitle(app), app.icon);
  };

  const items: { icon: string; title: string; desc: string }[] = [
    {
      icon: "gauge",
      title: t("診断情報"),
      desc: t("各アプリの動作状況や診断パネル"),
    },
    {
      icon: "activity",
      title: t("ルート・回路ラベル、データソース名"),
      desc: t("普段は隠れている内部の名前を表示"),
    },
    {
      icon: "triangle-alert",
      title: t("詳細なエラー"),
      desc: t("失敗したときの生のエラーメッセージ"),
    },
    {
      icon: "messages-square",
      title: t("フィードバックと評価"),
      desc: t("届いた声の一覧（オーナー端末のみ）"),
    },
  ];

  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "—";
    } catch {
      return "—";
    }
  })();

  const counts = state.kind === "loaded" ? state.inbox : null;

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <section className={`p-4 ${CARD}`}>
        <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <LucideGlyph name="sparkles" size={15} className="text-amber-500" />
          {t("有効になっている情報")}
        </h4>
        <ul className="space-y-2.5">
          {items.map((it) => (
            <li key={it.title} className="flex items-start gap-2.5">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-300">
                <LucideGlyph name={it.icon} size={14} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">
                  {it.title}
                </span>
                <span className="block text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {it.desc}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-col gap-3">
        <section className={`p-4 ${CARD}`}>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <LucideGlyph name="terminal" size={15} className="text-sky-500" />
            {t("開発者ツール")}
          </h4>
          <button
            type="button"
            onClick={openConsole}
            className="group flex w-full items-center gap-3 rounded-xl bg-white/70 px-3 py-2.5 text-left ring-1 ring-black/[0.06] transition hover:bg-white hover:ring-sky-400/50 active:scale-[0.99] dark:bg-white/[0.05] dark:ring-white/[0.08] dark:hover:bg-white/[0.09]"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-sm dark:from-slate-600 dark:to-slate-800">
              <LucideGlyph name="square-terminal" size={17} color="#fff" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">
                {t("コンソールを開く")}
              </span>
              <span className="block text-[11.5px] text-slate-500 dark:text-slate-400">
                {t("Chrome風の開発者コンソール（ログ確認・JavaScript実行）")}
              </span>
            </span>
            <LucideGlyph
              name="chevron-right"
              size={16}
              className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-sky-500"
            />
          </button>
        </section>

        <section className={`p-4 ${CARD}`}>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <LucideGlyph name="monitor" size={15} className="text-violet-500" />
            {t("端末情報")}
          </h4>
          <dl className="space-y-1.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t("画面")}</dt>
              <dd className="tabular-nums text-slate-800 dark:text-slate-100">
                {vp.w} × {vp.h} px ・ {t("拡大率")} {vp.dpr}x
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t("表示言語")}</dt>
              <dd className="truncate text-slate-800 dark:text-slate-100">
                {typeof navigator !== "undefined" ? navigator.language : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t("タイムゾーン")}</dt>
              <dd className="truncate text-slate-800 dark:text-slate-100">{tz}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t("接続")}</dt>
              <dd className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                <span
                  className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`}
                />
                {online ? t("オンライン") : t("オフライン")}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {counts && (
        <section className={`p-4 md:col-span-2 ${CARD}`}>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onJump("feedback")}
              className="group flex items-center gap-3 rounded-xl bg-white/60 px-3 py-2.5 text-left ring-1 ring-black/[0.05] transition hover:bg-white hover:ring-violet-400/50 active:scale-[0.99] dark:bg-white/[0.04] dark:ring-white/[0.08] dark:hover:bg-white/[0.08]"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet-500/12 text-violet-600 dark:text-violet-300">
                <LucideGlyph name="messages-square" size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-slate-500 dark:text-slate-400">
                  {t("フィードバック")}
                </span>
                <span className="text-lg font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                  {counts.items.length}
                </span>
              </span>
              <LucideGlyph
                name="chevron-right"
                size={16}
                className="text-slate-400 transition group-hover:translate-x-0.5"
              />
            </button>
            <button
              type="button"
              onClick={() => onJump("ratings")}
              className="group flex items-center gap-3 rounded-xl bg-white/60 px-3 py-2.5 text-left ring-1 ring-black/[0.05] transition hover:bg-white hover:ring-amber-400/50 active:scale-[0.99] dark:bg-white/[0.04] dark:ring-white/[0.08] dark:hover:bg-white/[0.08]"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-300">
                <LucideGlyph name="star" size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-slate-500 dark:text-slate-400">
                  {t("評価")}
                </span>
                <span className="text-lg font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                  {counts.ratings.length}
                </span>
              </span>
              <LucideGlyph
                name="chevron-right"
                size={16}
                className="text-slate-400 transition group-hover:translate-x-0.5"
              />
            </button>
          </div>
        </section>
      )}

      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 md:col-span-2">
        {t("開発者モードを無効にすると、これらの詳細表示は元に戻ります。")}
      </p>
    </div>
  );
}

/* --------------------------- feedback tab --------------------------- */

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative min-w-[150px] flex-1">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
        <LucideGlyph name="search" size={14} />
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`${INPUT} h-9 pl-8 pr-8 text-[13px]`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("検索をクリア")}
          className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <LucideGlyph name="x" size={12} />
        </button>
      )}
    </div>
  );
}

/* Owner reply box (2026-12-31): the reply reaches the sender
   device as an OS notification on its next access
   (lib/feedbackReplies). Records sent before dh existed cannot be
   delivered to; the relay still stores the reply. */
function ReplyBox({ id }: { id: string }) {
  const [text, setText] = useState("直したよ！");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  return (
    <div className="mt-2 flex gap-1.5">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="min-w-0 flex-1 rounded-lg bg-black/5 px-2 py-1 text-[12px] dark:bg-white/10"
        placeholder="返信（相手の次回アクセス時に通知）"
      />
      <button
        type="button"
        className={BTN_GHOST}
        disabled={sent || sending || !text.trim()}
        onClick={async () => {
          setSending(true);
          try {
            if (await replyToFeedback(id, text.trim())) setSent(true);
          } finally {
            setSending(false);
          }
        }}
      >
        {sent ? "送信済み" : "返信する"}
      </button>
    </div>
  );
}

function FeedbackTab({
  state,
  refreshing,
  loadError,
  errTitle,
  onReload,
}: {
  state: InboxState;
  refreshing: boolean;
  loadError: boolean;
  errTitle?: string;
  onReload: () => void;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const items = state.kind === "loaded" ? state.inbox.items : [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) =>
      `${it.text ?? ""} ${it.appId ?? ""}`.toLowerCase().includes(q),
    );
  }, [items, query]);

  const copy = async (text: string, key: string) => {
    const ok = await writeClipboard(text);
    if (!ok) return;
    setCopied(key);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600);
  };

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (state.kind === "loading" || state.kind === "idle") return <SkeletonList />;
  if (state.kind === "notOwner") {
    return (
      <StateCard icon="lock-keyhole" title={t("オーナーとして有効化した端末でのみ表示できます")}>
        <OwnerActivationCard variant="compact" onActivated={onReload} />
      </StateCard>
    );
  }
  if (state.kind === "error") {
    return (
      <StateCard icon="circle-alert" title={(errTitle ?? t("読み込みに失敗しました"))}>
        <button type="button" className={BTN_GHOST} onClick={onReload}>
          <LucideGlyph name="refresh-cw" size={14} />
          {t("読み込む")}
        </button>
      </StateCard>
    );
  }

  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder={t("フィードバックを検索")} />
        <button type="button" className={BTN_GHOST} onClick={onReload} disabled={refreshing}>
          <LucideGlyph name="refresh-cw" size={14} className={refreshing ? "animate-spin" : ""} />
          {t("再読み込み")}
        </button>
        <button
          type="button"
          className={BTN_GHOST}
          disabled={filtered.length === 0}
          onClick={() => void copy(filtered.map(itemPlain).join("\n\n"), "all")}
        >
          <LucideGlyph name={copied === "all" ? "check" : "clipboard-copy"} size={14} />
          {copied === "all" ? t("コピーしました") : t("すべてコピー")}
        </button>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500 dark:text-slate-400">
        <span>
          {t("表示中")}{" "}
          <span className="font-medium tabular-nums text-slate-700 dark:text-slate-200">
            {filtered.length}
          </span>{" "}
          / {items.length} {t("件")}
        </span>
        {loadError && (
          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-300">
            <LucideGlyph name="circle-alert" size={11} />
            {(errTitle ?? t("読み込みに失敗しました"))}
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <StateCard icon="messages-square" title={t("まだ届いていません")} />
      ) : filtered.length === 0 ? (
        <StateCard icon="search" title={t("見つかりませんでした")} />
      ) : (
        <ul className="space-y-2">
          {filtered.map((it) => {
            const text = it.text ?? "";
            const long = text.length > 140 || text.split("\n").length > 3;
            const open = expanded.has(it.id);
            const isCopied = copied === it.id;
            return (
              <li
                key={it.id}
                className="group rounded-xl bg-white/75 px-3 py-2.5 ring-1 ring-black/[0.06] backdrop-blur-sm transition hover:ring-black/[0.12] dark:bg-white/[0.045] dark:ring-white/[0.08] dark:hover:ring-white/[0.16]"
              >
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <LucideGlyph name="clock" size={11} />
                    {fmtDate(it.ts)}
                  </span>
                  {it.appId && (
                    <span className="rounded-md bg-sky-500/10 px-1.5 py-0.5 font-medium text-sky-700 dark:text-sky-300">
                      {it.appId}
                    </span>
                  )}
                  {it.image && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 px-1.5 py-0.5 font-medium text-violet-700 dark:text-violet-300">
                      <LucideGlyph name="image" size={11} />
                      {t("画像つき")}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void copy(itemPlain(it), it.id)}
                    aria-label={t("このフィードバックをコピー")}
                    className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-500 transition hover:bg-black/5 hover:text-slate-800 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <LucideGlyph name={isCopied ? "check" : "copy"} size={12} />
                    {isCopied ? t("コピーしました") : t("コピー")}
                  </button>
                </div>
                {text ? (
                  <p
                    className={`whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 ${
                      !open && long ? "line-clamp-3" : ""
                    }`}
                  >
                    {text}
                  </p>
                ) : (
                  <p className="text-[13px] italic text-slate-400 dark:text-slate-500">
                    {t("本文なし")}
                  </p>
                )}
                {long && (
                  <button
                    type="button"
                    onClick={() => toggle(it.id)}
                    className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-amber-700 hover:underline dark:text-amber-300"
                  >
                    <LucideGlyph name={open ? "chevron-up" : "chevron-down"} size={12} />
                    {open ? t("折りたたむ") : t("続きを読む")}
                  </button>
                )}
                <ReplyBox id={it.id} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------- ratings tab ---------------------------- */

function RatingsTab({
  state,
  refreshing,
  loadError,
  errTitle,
  onReload,
}: {
  state: InboxState;
  refreshing: boolean;
  loadError: boolean;
  errTitle?: string;
  onReload: () => void;
}) {
  const [query, setQuery] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const ratings = state.kind === "loaded" ? state.inbox.ratings : [];

  const avg = useMemo(() => {
    if (ratings.length === 0) return 0;
    const sum = ratings.reduce((a, r) => a + (r.score ?? 0), 0);
    return sum / ratings.length;
  }, [ratings]);

  const distribution = useMemo(() => {
    const map: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of ratings) {
      const s = r.score ?? 0;
      if (s >= 1 && s <= 5) map[s] += 1;
    }
    return map;
  }, [ratings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ratings.filter((r) => {
      if (score !== null && (r.score ?? 0) !== score) return false;
      if (!q) return true;
      return `${r.comment ?? ""} ${r.appId ?? ""} ${r.appVersion ?? ""}`.toLowerCase().includes(q);
    });
  }, [ratings, query, score]);

  const copy = async (text: string, key: string) => {
    const ok = await writeClipboard(text);
    if (!ok) return;
    setCopied(key);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600);
  };

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (state.kind === "loading" || state.kind === "idle") return <SkeletonList />;
  if (state.kind === "notOwner") {
    return (
      <StateCard icon="lock-keyhole" title={t("オーナーとして有効化した端末でのみ表示できます")}>
        <OwnerActivationCard variant="compact" onActivated={onReload} />
      </StateCard>
    );
  }
  if (state.kind === "error") {
    return (
      <StateCard icon="circle-alert" title={(errTitle ?? t("読み込みに失敗しました"))}>
        <button type="button" className={BTN_GHOST} onClick={onReload}>
          <LucideGlyph name="refresh-cw" size={14} />
          {t("読み込む")}
        </button>
      </StateCard>
    );
  }

  return (
    <div>
      {ratings.length > 0 && (
        <div className={`mb-3 flex flex-col gap-4 p-4 sm:flex-row sm:items-center ${CARD}`}>
          <div className="flex items-center gap-3 sm:shrink-0 sm:flex-col sm:gap-0.5 sm:border-r sm:border-black/5 sm:pr-5 sm:dark:border-white/10">
            <div className="text-3xl font-bold tabular-nums tracking-tight text-amber-600 dark:text-amber-300">
              {avg.toFixed(1)}
            </div>
            <div className="flex flex-col items-start sm:items-center">
              <Stars score={avg} size={14} />
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {t("平均")} ・ {ratings.length} {t("件")}
              </div>
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            {[5, 4, 3, 2, 1].map((s) => {
              const n = distribution[s];
              const pct = ratings.length ? Math.round((n / ratings.length) * 100) : 0;
              return (
                <div
                  key={s}
                  className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400"
                >
                  <span className="w-3 text-right tabular-nums">{s}</span>
                  <LucideGlyph name="star" size={10} className="text-amber-500" />
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-5 text-right tabular-nums">{n}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder={t("評価を検索")} />
        <button type="button" className={BTN_GHOST} onClick={onReload} disabled={refreshing}>
          <LucideGlyph name="refresh-cw" size={14} className={refreshing ? "animate-spin" : ""} />
          {t("再読み込み")}
        </button>
        <button
          type="button"
          className={BTN_GHOST}
          disabled={filtered.length === 0}
          onClick={() => void copy(filtered.map(ratingPlain).join("\n"), "all")}
        >
          <LucideGlyph name={copied === "all" ? "check" : "clipboard-copy"} size={14} />
          {copied === "all" ? t("コピーしました") : t("すべてコピー")}
        </button>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setScore(null)}
          aria-pressed={score === null}
          className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
            score === null
              ? "bg-amber-500 text-white shadow-sm"
              : "bg-black/[0.05] text-slate-600 hover:bg-black/[0.09] dark:bg-white/[0.07] dark:text-slate-300 dark:hover:bg-white/[0.12]"
          }`}
        >
          {t("すべて")} {ratings.length}
        </button>
        {[5, 4, 3, 2, 1].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setScore(score === s ? null : s)}
            aria-pressed={score === s}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
              score === s
                ? "bg-amber-500 text-white shadow-sm"
                : "bg-black/[0.05] text-slate-600 hover:bg-black/[0.09] dark:bg-white/[0.07] dark:text-slate-300 dark:hover:bg-white/[0.12]"
            }`}
          >
            <LucideGlyph name="star" size={10} />
            {s} <span className="tabular-nums opacity-70">{distribution[s]}</span>
          </button>
        ))}
        <span className="ml-auto text-[11.5px] text-slate-500 dark:text-slate-400">
          {t("表示中")}{" "}
          <span className="font-medium tabular-nums text-slate-700 dark:text-slate-200">
            {filtered.length}
          </span>{" "}
          / {ratings.length} {t("件")}
        </span>
      </div>

      {loadError && (
        <p className="mb-2 inline-flex items-center gap-1 text-[11.5px] text-red-600 dark:text-red-300">
          <LucideGlyph name="circle-alert" size={11} />
          {(errTitle ?? t("読み込みに失敗しました"))}
        </p>
      )}

      {ratings.length === 0 ? (
        <StateCard icon="star" title={t("まだ届いていません")} />
      ) : filtered.length === 0 ? (
        <StateCard icon="search" title={t("見つかりませんでした")} />
      ) : (
        <ul className="space-y-2">
          {filtered.map((r) => {
            const s = r.score ?? 0;
            const comment = r.comment ?? "";
            const long = comment.length > 140 || comment.split("\n").length > 3;
            const open = expanded.has(r.id);
            const isCopied = copied === r.id;
            return (
              <li
                key={r.id}
                className="group rounded-xl bg-white/75 px-3 py-2.5 ring-1 ring-black/[0.06] backdrop-blur-sm transition hover:ring-black/[0.12] dark:bg-white/[0.045] dark:ring-white/[0.08] dark:hover:ring-white/[0.16]"
              >
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Stars score={s} size={12} />
                  <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    ★{r.score ?? "-"}
                  </span>
                  {r.appId && (
                    <span className="rounded-md bg-sky-500/10 px-1.5 py-0.5 font-medium text-sky-700 dark:text-sky-300">
                      {r.appId}
                    </span>
                  )}
                  {r.appVersion && (
                    <span className="rounded-md bg-black/[0.05] px-1.5 py-0.5 font-medium text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
                      v{r.appVersion}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <LucideGlyph name="clock" size={11} />
                    {fmtDate(r.ts ?? r.at)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copy(ratingPlain(r), r.id)}
                    aria-label={t("この評価をコピー")}
                    className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-500 transition hover:bg-black/5 hover:text-slate-800 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <LucideGlyph name={isCopied ? "check" : "copy"} size={12} />
                    {isCopied ? t("コピーしました") : t("コピー")}
                  </button>
                </div>
                {comment ? (
                  <>
                    <p
                      className={`whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 ${
                        !open && long ? "line-clamp-3" : ""
                      }`}
                    >
                      {comment}
                    </p>
                    {long && (
                      <button
                        type="button"
                        onClick={() => toggle(r.id)}
                        className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-amber-700 hover:underline dark:text-amber-300"
                      >
                        <LucideGlyph name={open ? "chevron-up" : "chevron-down"} size={12} />
                        {open ? t("折りたたむ") : t("続きを読む")}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="text-[13px] italic text-slate-400 dark:text-slate-500">
                    {t("コメントなし")}
                  </p>
                )}
                <ReplyBox id={r.id} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* --------------------------- unlocked view --------------------------- */

function DevDashboard() {
  const [tab, setTab] = useState<TabId>("overview");
  const [state, setState] = useState<InboxState>({ kind: "idle" });
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [errInfo, setErrInfo] = useState<RelayErrorInfo | null>(null);

  // Same read path as the previous viewer: ensureRx() → isRxOwner()
  // → fetchFeedbackInbox(). Read-only; nothing is sent back.
  const load = useCallback(async () => {
    setLoadError(false);
    setErrInfo(null);
    setRefreshing(true);
    setState((prev): InboxState => (prev.kind === "loaded" ? prev : { kind: "loading" }));
    await ensureRx();
    if (!isRxOwner()) {
      setState({ kind: "notOwner" });
      setRefreshing(false);
      return;
    }
    try {
      const inbox = await fetchFeedbackInbox();
      setState({ kind: "loaded", inbox });
    } catch (err) {
      // 2026-12-31: keep WHY the inbox read failed (status/timeout/owner).
      setErrInfo(classifyRelayError(err));
      setLoadError(true);
      setState((prev): InboxState => (prev.kind === "loaded" ? prev : { kind: "error" }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 2026-12-31: the owner certificate was just issued (ここで有効化)
  // on this page — retry the inbox read that answered notOwner.
  const ownerCert = useOwnerCert();
  useEffect(() => {
    if (ownerCert.owner && state.kind === "notOwner") void load();
  }, [ownerCert.owner, state.kind, load]);

  const counts = state.kind === "loaded" ? state.inbox : null;
  const tabs: { id: TabId; label: string; icon: string; count?: number }[] = [
    { id: "overview", label: t("概要"), icon: "code" },
    { id: "feedback", label: t("フィードバック"), icon: "messages-square", count: counts?.items.length },
    { id: "ratings", label: t("評価"), icon: "star", count: counts?.ratings.length },
  ];

  return (
    <section className="mb-6">
      {/* status banner */}
      <div
        className={`relative mb-3 overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-500/[0.12] via-teal-500/[0.05] to-transparent shadow-sm ring-1 ring-emerald-500/25 backdrop-blur-xl dark:from-emerald-400/[0.12] dark:ring-emerald-400/25`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-40 w-40 rounded-full bg-emerald-400/20 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center gap-3 p-4">
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md shadow-emerald-500/30">
            <LucideGlyph name="shield-check" size={20} color="#fff" />
            <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {t("開発者モード")}
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {t("有効")}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t("開発者モードは有効です。診断情報や詳細なエラーが表示されています。")}
            </p>
          </div>
          <button
            type="button"
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/80 px-3 text-[12.5px] font-medium text-slate-700 ring-1 ring-black/10 transition hover:bg-white active:scale-[0.98] dark:bg-white/[0.08] dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/[0.14]"
            onClick={() => setDevMode(false)}
          >
            <LucideGlyph name="power" size={14} />
            {t("無効にする")}
          </button>
        </div>
      </div>

      {/* Owner certificate (kind "o"): status + one-tap activation.
          Developer mode alone never unlocks the owner-only data. */}
      <div className="mb-3">
        <OwnerActivationCard variant="full" onActivated={() => void load()} />
      </div>

      {/* tabs */}
      <div
        role="tablist"
        aria-label={t("開発者モードの表示切替")}
        className="mb-3 flex w-full gap-1 overflow-x-auto rounded-2xl bg-black/[0.045] p-1 dark:bg-white/[0.06] sm:w-auto sm:max-w-md"
      >
        {tabs.map((tb) => (
          <button
            key={tb.id}
            role="tab"
            type="button"
            aria-selected={tab === tb.id}
            onClick={() => setTab(tb.id)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-[13px] font-medium transition ${
              tab === tb.id
                ? "bg-white text-slate-900 shadow-sm ring-1 ring-black/5 dark:bg-white/15 dark:text-white dark:ring-white/10"
                : "text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            }`}
          >
            <LucideGlyph name={tb.icon} size={14} />
            {tb.label}
            {tb.count !== undefined && (
              <span className="rounded-full bg-black/[0.07] px-1.5 text-[11px] tabular-nums dark:bg-white/10">
                {tb.count}
              </span>
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === "overview" && <OverviewTab state={state} onJump={setTab} />}
        {tab === "feedback" && (
          <FeedbackTab
            state={state}
            refreshing={refreshing}
            loadError={loadError}
            errTitle={relayErrorHeadline(errInfo ?? { code: "unknown" }, "feedback")}
            onReload={() => void load()}
          />
        )}
        {tab === "ratings" && (
          <RatingsTab
            state={state}
            refreshing={refreshing}
            loadError={loadError}
            errTitle={relayErrorHeadline(errInfo ?? { code: "unknown" }, "feedback")}
            onReload={() => void load()}
          />
        )}
      </div>
    </section>
  );
}

/**
 * Settings → 開発者 panel. Renders the unlock form while the mode is
 * off, and the tabbed dashboard while it is on (same gating: the
 * page itself only mounts this in the main build).
 */
export default function DeveloperPanel() {
  const dev = useDevMode();
  if (!dev) return <UnlockCard />;
  return <DevDashboard />;
}
