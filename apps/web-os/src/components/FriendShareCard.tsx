import { useCallback, useMemo, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import QrView from "./QrView";
import { t } from "../lib/i18n";
import { getSettings, shellThemeOf } from "../lib/settings";
import { issueInviteLink } from "../lib/shareRewards";
import { trackShareClick, trackShareDone } from "../lib/activityAnalytics";
import "../lib/i18n/quickDock";

/**
 * 「友だちに送る」 card (2026-12-30, owner request 「『友だちに送る』を
 * もっと分かりやすくして。導線を前面に」).
 *
 * One compact block used in two places — the always-visible QuickDock
 * popover on the desktop and the Support app's top section:
 *   - 1 tap copies the invite link (also marks the share → unlocks the
 *     limited share-reward wallpapers, lib/shareRewards);
 *   - LINE / X share intents with the link + message pre-filled;
 *   - the native share sheet (navigator.share) when the device has it;
 *   - a small QR for showing the link to someone next to you.
 *
 * The invite link carries ?ref=<code> so the friend who opens it also
 * gets the limited-wallpaper perk. Every action counts as one
 * share_click (channel = friend_copy / friend_line / friend_x /
 * friend_native) for the activity analytics.
 */
export default function FriendShareCard({
  onDone,
}: {
  /** Called after a share action succeeded (e.g. to close the popover). */
  onDone?: () => void;
} = {}) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  // Shown before the invite link is issued: the plain page URL.
  const baseUrl = useMemo(() => {
    try {
      const u = new URL(window.location.href);
      u.search = "";
      u.hash = "";
      return u.toString();
    } catch {
      return "";
    }
  }, []);

  const shareText = t("ブラウザで動くデスクトップ「Web OS」。アプリもゲームもブラウザも入ってて、インストールなしで開けるよ。");

  const ensureLink = useCallback((): string => {
    if (link) return link;
    const created = issueInviteLink({ theme: shellThemeOf(getSettings()) });
    setLink(created);
    return created;
  }, [link]);

  const copy = async () => {
    if (busy) return;
    setBusy("copy");
    try {
      const url = ensureLink();
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        /* clipboard unavailable: the URL field below stays selectable */
      }
      setCopied(true);
      trackShareClick("friend_copy");
      trackShareDone("friend_copy");
      window.setTimeout(() => setCopied(false), 2000);
      onDone?.();
    } finally {
      setBusy(null);
    }
  };

  const openIntent = (kind: "line" | "x") => {
    if (busy) return;
    setBusy(kind);
    try {
      const url = ensureLink();
      const body = `${shareText}\n${url}`;
      const target =
        kind === "line"
          ? `https://line.me/R/msg/text/?${encodeURIComponent(body)}`
          : `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
      trackShareClick(kind === "line" ? "friend_line" : "friend_x");
      window.open(target, "_blank", "noopener,noreferrer");
      trackShareDone(kind === "line" ? "friend_line" : "friend_x");
      onDone?.();
    } finally {
      setBusy(null);
    }
  };

  const nativeShare = async () => {
    if (busy) return;
    setBusy("native");
    try {
      const url = ensureLink();
      await navigator.share({ title: "Web OS", text: shareText, url });
      trackShareClick("friend_native");
      trackShareDone("friend_native");
      onDone?.();
    } catch {
      /* dismissed / unsupported: nothing to report */
    } finally {
      setBusy(null);
    }
  };

  const shown = link ?? baseUrl;

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
        {t("このリンクを送るだけ。相手もインストールなしで、すぐに Web OS を使えます。")}
      </p>
      <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-2.5 py-1.5 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
        <input
          readOnly
          value={shown}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t("リンクをコピー")}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-slate-600 outline-none dark:text-slate-300"
        />
      </div>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void copy()}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3 text-sm font-bold text-white shadow-sm shadow-sky-500/30 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
      >
        <LucideGlyph name={copied ? "check" : "share-2"} size={16} color="#fff" />
        {copied ? t("コピーしました") : t("リンクをコピー")}
      </button>
      {/* Fixed columns + nowrap (2026-12-30 QA): flex-wrap with flex-1
          squeezed 「LINEで送る」 into 「LINEで / 送る」 on the 310px card. */}
      <div className={`grid gap-1.5 ${canNativeShare ? "grid-cols-3" : "grid-cols-2"}`}>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => openIntent("line")}
          className="flex min-h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-[#06C755] px-1.5 text-[12px] font-semibold text-white transition hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
        >
          <LucideGlyph name="send" size={14} color="#fff" />
          {t("LINEで送る")}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => openIntent("x")}
          className="flex min-h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-slate-900 px-1.5 text-[12px] font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
        >
          <LucideGlyph name="share-2" size={14} />
          {t("Xでポスト")}
        </button>
        {canNativeShare && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void nativeShare()}
            className="flex min-h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-white px-1.5 text-[12px] font-semibold text-slate-700 ring-1 ring-black/10 transition hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60 dark:bg-white/10 dark:text-slate-100 dark:ring-white/15"
          >
            <LucideGlyph name="plus" size={14} />
            {t("その他で共有")}
          </button>
        )}
      </div>
      <div className="flex items-center gap-2.5 rounded-xl bg-emerald-500/10 px-2.5 py-2 ring-1 ring-emerald-500/20">
        <QrView text={shown || "https://web-os.invalid/"} size={72} />
        <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-emerald-800 dark:text-emerald-200">
          {t("招待リンクで限定壁紙も解放されます（相手にも特典）。")}
        </p>
      </div>
    </div>
  );
}
