import { useEffect, useRef, useState } from "react";
import {
  runShareTarget,
  shareTargets,
  type ShareContent,
  type ShareTargetId,
} from "../lib/share";
import { t } from "../lib/i18n";
import { LucideGlyph, NamedIcon } from "./AppIcon";
import QrView from "./QrView";
import { getSettings, shellThemeOf } from "../lib/settings";
import { issueInviteLink, markShareIssued } from "../lib/shareRewards";
import { trackShareClick, trackShareDone } from "../lib/activityAnalytics";
import "../lib/i18n/wave8";

/**
 * Web OS share sheet (Wave 8): the OS-common sheet behind
 * lib/share. Apps keep a ShareContent in state and render this
 * when non-null; the sheet lists only the targets that can
 * really receive the content (lib/share shareTargets) and runs
 * the chosen one, reporting the outcome inline and through the
 * notification centre. Styled after the shell's other modal
 * panels (rounded card on a dimmed backdrop).
 */
export default function ShareSheet({
  content,
  onClose,
}: {
  content: ShareContent;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<ShareTargetId | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const targets = shareTargets(content);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Dialog basics (audit #5/#27): Escape closes and focus lands
  // inside the sheet on open instead of staying behind it.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Minimal focus trap: keep Tab cycling inside the card.
  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !cardRef.current) return;
    const focusables = cardRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const run = async (id: ShareTargetId) => {
    if (busy) return;
    setBusy(id);
    setStatus(null);
    try {
      await runShareTarget(id, content);
      // Sharing content counts as issuing a share (2026-12-28): grants
      // the share reward (limited wallpapers, lib/shareRewards).
      markShareIssued();
      trackShareClick("share_sheet");
      trackShareDone("share_sheet");
      onClose();
    } catch (e) {
      // A dismissed native share sheet is a cancel, not an error.
      if (e instanceof DOMException && e.name === "AbortError") {
        setStatus(t("共有がキャンセルされました"));
      } else if (id === "vfs") {
        setStatus(
          t("保存に失敗しました: {msg}", {
            msg: e instanceof Error ? e.message : String(e),
          }),
        );
      } else if (id === "clipboard") {
        setStatus(t("コピーに失敗しました"));
      } else {
        setStatus(e instanceof Error ? e.message : String(e));
      }
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t("共有")}
      onClick={onClose}
      onKeyDown={trapTab}
    >
      <div
        ref={cardRef}
        className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center gap-2">
          <span className="text-base"><LucideGlyph name="share-2" size={16} /></span>
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800 dark:text-slate-100">
            {content.title || t("共有する")}
          </span>
          <button
            type="button"
            ref={closeRef}
            onClick={onClose}
            aria-label={t("閉じる")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 active:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:active:bg-slate-700"
          >
            <LucideGlyph name="x" size={16} />
          </button>
        </div>
        {content.text && (
          <p className="mb-2 line-clamp-3 whitespace-pre-wrap text-xs text-slate-500 dark:text-slate-400">
            {content.text}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          {targets.length === 0 && (
            <p className="px-1 py-2 text-sm text-slate-500 dark:text-slate-400">
              {t("共有先がありません")}
            </p>
          )}
          {targets.map((target) => (
            <button
              key={target.id}
              type="button"
              disabled={busy !== null}
              onClick={() => void run(target.id)}
              className="flex items-center gap-3 rounded-xl bg-slate-100 px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-200 active:bg-slate-300 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:active:bg-slate-600"
            >
              <NamedIcon name={target.icon} size={19} />
              <span className="flex-1">{target.label}</span>
              {busy === target.id && <span className="text-xs text-slate-400">…</span>}
            </button>
          ))}
        </div>
        {status && (
          <p role="status" className="mt-2 rounded bg-amber-100 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
            {status}
          </p>
        )}
        {/* Invite link & share reward (2026-12-28): issuing the link
            unlocks the limited share-reward wallpapers everywhere. */}
        <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-left text-sm font-semibold text-white transition hover:bg-emerald-500"
            onClick={async () => {
              const link = inviteLink ?? issueInviteLink({ theme: shellThemeOf(getSettings()) });
              setInviteLink(link);
              trackShareClick("invite_link");
              try {
                await navigator.clipboard.writeText(link);
                setInviteCopied(true);
                trackShareDone("invite_link");
                window.setTimeout(() => setInviteCopied(false), 1800);
              } catch {
                /* clipboard unavailable: the link field stays selectable */
              }
            }}
          >
            <LucideGlyph name="share-2" size={16} />
            <span className="flex-1">
              {inviteCopied
                ? t("招待リンクをコピーしました（限定壁紙を解放！）")
                : inviteLink
                  ? t("招待リンクをもう一度コピー")
                  : t("招待リンクを共有（限定壁紙が解放されます）")}
            </span>
          </button>
          {inviteLink && (
            <div className="mt-2 flex items-center gap-2">
              <QrView text={inviteLink} size={112} invite />
              <input
                readOnly
                value={inviteLink}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={t("招待リンク")}
                className="min-w-0 flex-1 rounded-lg bg-slate-100 px-2 py-1.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
