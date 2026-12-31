import { useState, type ReactNode } from "react";
import { LucideGlyph } from "./AppIcon";
import { t } from "../lib/i18n";
import "../lib/i18n/developerPanel";
import { useCloudSession } from "../lib/cloudSync";
import { claimRxOwner, getRxState, useRx } from "../lib/rx";
import { setPendingSettingsConcept } from "../lib/storeIntent";
import { appById, appTitle } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";

/**
 * Owner certificate (rx owner token, kind "o") — shared activation UI
 * (2026-12-31, owner report: 「解除して tachan5 ゆーざにしたのに
 * みれないのよ」).
 *
 * Developer mode (the local passphrase) only reveals the developer
 * surfaces. The owner-only data behind them (feedback inbox, ratings,
 * visit / activity aggregates) is authorised by the relay-verified
 * owner token (kind "o") that this device holds — and that token is
 * issued only by the relay (POST /rx/owner, claimRxOwner) while the
 * cloud session is the owner account Tachan5.
 *
 * This card shows the current state (取得済み / 未取得) and, when it is
 * missing, offers the same one-tap activation the RxPanel owner card
 * uses (claimRxOwner). Nothing here loosens the relay rules: no token
 * is minted client-side and every owner read is still verified
 * server-side.
 */

export const OWNER_ACCOUNT_ID = "tachan5";

export function isOwnerAccountId(accountId: string | null | undefined): boolean {
  return !!accountId && accountId.toLowerCase() === OWNER_ACCOUNT_ID;
}

export interface OwnerCertState {
  ready: boolean;
  owner: boolean;
  kind?: string;
  exp?: number;
}

/** Reactive view: this device holds a verified owner token (kind "o"). */
export function useOwnerCert(): OwnerCertState {
  const { ready } = useRx();
  const st = getRxState();
  const owner = ready && st.pro && st.kind === "o";
  return { ready, owner, kind: st.kind, exp: owner ? st.exp : undefined };
}

function fmtExp(exp?: number): string {
  if (typeof exp !== "number" || exp <= 0) return "";
  const ms = exp < 1e12 ? exp * 1000 : exp;
  return new Date(ms).toLocaleString("ja-JP");
}

const CARD =
  "rounded-2xl bg-white/75 shadow-sm ring-1 ring-black/[0.06] backdrop-blur-xl dark:bg-white/[0.045] dark:ring-white/10";
const BTN_OWNER =
  "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-[13px] font-semibold text-white shadow-sm shadow-violet-500/30 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";
const BTN_GHOST =
  "inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-white/80 px-3 py-2 text-[12.5px] font-medium text-slate-700 ring-1 ring-black/10 transition hover:bg-white active:scale-[0.98] sm:w-auto dark:bg-white/[0.06] dark:text-slate-100 dark:ring-white/15 dark:hover:bg-white/[0.12]";

export interface OwnerActivationCardProps {
  /** "full" = status card (設定 → 開発者); "compact" = inline unlock for the notOwner panels. */
  variant?: "full" | "compact";
  /** Called once the owner token has been issued and stored on this device. */
  onActivated?: () => void;
}

export function OwnerActivationCard({
  variant = "full",
  onActivated,
}: OwnerActivationCardProps) {
  const cert = useOwnerCert();
  const session = useCloudSession();
  const wm = useWindowManager();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountId = session?.accountId ?? null;
  const ownerAccount = isOwnerAccountId(accountId);
  const compact = variant === "compact";

  const activate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const ok = await claimRxOwner();
    setBusy(false);
    if (ok) onActivated?.();
    else setError(t("所有者としての有効化に失敗しました（通信環境をご確認ください）"));
  };

  const openAccounts = () => {
    // Same one-shot intent the AI concierge uses: the next Settings
    // window opens on its アカウント page.
    setPendingSettingsConcept("account");
    const app = appById("settings");
    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
  };

  /* ---------------------------- 取得済み ---------------------------- */
  if (cert.ready && cert.owner) {
    if (compact) {
      return (
        <p className="mt-2 inline-flex items-center justify-center gap-1.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
          <LucideGlyph name="shield-check" size={14} />
          {t("所有者証（Pro）は取得済みです")}
        </p>
      );
    }
    return (
      <section className={`${CARD} p-4`}>
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-md shadow-emerald-500/30">
            <LucideGlyph name="shield-check" size={20} color="#fff" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t("所有者証（Pro・集計の解錠）")}
              </h4>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <LucideGlyph name="check" size={11} />
                {t("取得済み")}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t("所有者証が有効です。フィードバック・評価・訪問集計などのオーナー専用画面を表示できます。")}
            </p>
            {cert.exp ? (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {t("有効期限")}: {fmtExp(cert.exp)}
              </p>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  /* ---------------------------- 未取得 ---------------------------- */
  const badge = cert.ready ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
      <LucideGlyph name="lock-keyhole" size={11} />
      {t("未取得")}
    </span>
  ) : (
    <span className="text-[11px] text-slate-500 dark:text-slate-400">
      {t("確認中…")}
    </span>
  );

  let action: ReactNode = null;
  if (cert.ready) {
    if (ownerAccount) {
      action = (
        <>
          <button
            type="button"
            onClick={() => void activate()}
            disabled={busy}
            className={`${BTN_OWNER} mt-3`}
          >
            {busy ? (
              <LucideGlyph name="refresh-cw" size={15} className="animate-spin" />
            ) : (
              <LucideGlyph name="shield-check" size={15} />
            )}
            <span className="break-words">
              {busy ? t("有効化しています…") : t("所有者として有効化（Pro・集計を解錠）")}
            </span>
          </button>
          {error && (
            <p
              role="alert"
              className="mt-2 break-words text-[12px] font-medium text-red-600 dark:text-red-300"
            >
              {error}
            </p>
          )}
        </>
      );
    } else {
      action = (
        <>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
            {accountId
              ? t(
                  "現在は「{accountId}」でログイン中です。設定 → アカウント で Tachan5 にログインし直すと有効化できます。",
                  { accountId },
                )
              : t(
                  "有効化には Tachan5（クラウドアカウント）でのログインが必要です。設定 → アカウント で Tachan5 としてログインしてください。",
                )}
          </p>
          <button type="button" onClick={openAccounts} className={`${BTN_GHOST} mt-2`}>
            <LucideGlyph name="users" size={14} />
            {t("設定 → アカウント を開く")}
          </button>
        </>
      );
    }
  }

  if (compact) {
    return (
      <div className="mt-3 flex w-full max-w-md flex-col items-center">
        {badge}
        {action}
      </div>
    );
  }

  return (
    <section className={`${CARD} p-4`}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-md shadow-violet-500/30">
          <LucideGlyph name="id-card" size={20} color="#fff" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t("所有者証（Pro・集計の解錠）")}
            </h4>
            {badge}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {t(
              "開発者モードが有効でも、オーナー専用のフィードバック・評価・訪問集計は、この端末に所有者証（Pro）がないと表示されません。",
            )}
          </p>
          {action}
          {cert.ready && cert.kind === "t" && (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {t("この端末は Scratch タスクの Pro が有効ですが、所有者証（kind: o）ではありません。")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default OwnerActivationCard;
