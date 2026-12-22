import { useEffect, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/RxPanel";
import {
  visibleAdGateTiers,
  checkScratch,
  checkX,
  claimRxOwner,
  claimRxTasks,
  fetchRxConfig,
  getRxState,
  issueRxCode,
  useRx,
  type RxConfig,
  type ScratchCheck,
  type XCheck,
} from "../lib/rx";
import { useCloudSession } from "../lib/cloudSync";
import {
  AdGateIntroModal,
  hasSeenAdGateIntro,
  openAdGate,
} from "../components/AdGateIntroModal";
import type { AdGateTier } from "../lib/rx";
import { I18nText } from "../components/I18nText";

/**
 * RxUnlockPanel — the shared Pro unlock panel (2026-12-05).
 *
 * NOT a standalone app: it is not registered in the app registry
 * or any pack map. Host apps import it and render it inside their
 * own window (e.g. as the gate screen shown when a free-tier limit
 * is hit):
 *
 *   import { RxUnlockPanel } from "./RxPanel"; // path per host app
 *   …
 *   {!pro && <RxUnlockPanel onUnlocked={() => { … }} />}
 *
 * Props:
 *   onUnlocked?: () => void — called once the entitlement becomes
 *   active through this panel (task claim or owner claim). Hosts
 *   that simply re-render on useRx() do not need it.
 *
 * What it does (pro-tier spec): Pro needs NO account. Completing
 * EITHER of the two tasks below makes the relay issue a signed
 * entitlement token, which this device verifies and stores
 * locally (lib/rx). Since 2026-12-13 both tasks run on a
 * one-time code: the panel asks the relay for a short code
 * (WOS-XXXX, 30 min, single use), the user posts that code
 * inside their X reply / Scratch comment, and the relay matches
 * BOTH the entered username as the post's author AND the code
 * in its text — so nobody can claim with somebody else's ID.
 * The tasks:
 *
 *  1. X task — like + a reply carrying the code on the
 *     relay-configured post. A like cannot be observed from
 *     outside with the data paths the relay has, so it is asked
 *     for but is not a gate condition.
 *  2. Scratch task — a comment carrying the code on the
 *     configured project. Favorite / love / 5+ studios are still
 *     asked for in the copy, as non-gated requests.
 *
 * While the cloud session belongs to YourOwnerName, an owner button
 * (claimRxOwner) offers the same entitlement without the tasks.
 *
 * A third path (2026-12-13) sits below the tasks: the ad gate.
 * When at least one tier in lib/rx AD_GATE_TIERS has a URL, a
 * tier picker (safety-leaning tier first, as the default) opens
 * the chosen ad locker in a new tab; passing it returns the
 * visitor via the relay's /rx/adgate with a 24-hour token, which
 * lib/rx stores on arrival. The panel copy teases a surprise and
 * the every-3rd-pass upper-tier guarantee without naming
 * contents. High tiers show an extra safety note.
 */

const SCRATCH_NAME_KEY = "webos.rx.scratchName";
const X_NAME_KEY = "webos.rx.xName";
const CODE_KEY = "webos.rx.code.v1";

export interface RxUnlockPanelProps {
  onUnlocked?: () => void;
}

function expLabel(exp?: number): string {
  if (typeof exp !== "number" || exp <= 0) return "";
  const ms = exp < 1e12 ? exp * 1000 : exp;
  return new Date(ms).toLocaleString("ja-JP");
}

interface StoredCode {
  code: string;
  exp: number;
}

/** The issued one-time code survives a panel remount (the gated
 *  app may close while the user goes off to post the code), so
 *  it is kept in localStorage; an expired one is dropped here. */
function loadStoredCode(): StoredCode | null {
  try {
    const raw = localStorage.getItem(CODE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCode;
    if (typeof parsed.code !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <span
      className={
        ok
          ? "font-bold text-emerald-600 dark:text-emerald-400"
          : "font-bold text-slate-400 dark:text-slate-500"
      }
    >
      {ok ? <LucideGlyph name="check" size={13} color="#34d399" /> : <LucideGlyph name="square" size={13} />}
    </span>
  );
}

export function RxUnlockPanel({ onUnlocked }: RxUnlockPanelProps) {
  const { pro, ready } = useRx();
  const rxState = getRxState();
  const session = useCloudSession();

  const adTiers = visibleAdGateTiers();
  const [adTierId, setAdTierId] = useState<string>(() => adTiers[0]?.id ?? "");
  const adTier = adTiers.find((tier) => tier.id === adTierId) ?? adTiers[0];
  // First-time ad-gate interrupt (2026-12-15): the tier whose
  // intro modal is currently open, if any.
  const [introTier, setIntroTier] = useState<AdGateTier | null>(null);

  const [config, setConfig] = useState<RxConfig | null>(null);
  const [xName, setXName] = useState<string>(() => {
    try {
      return localStorage.getItem(X_NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [xChecking, setXChecking] = useState(false);
  const [xCheck, setXCheck] = useState<XCheck | null>(null);
  const [xCheckError, setXCheckError] = useState<string | null>(null);
  const [scratchName, setScratchName] = useState<string>(() => {
    try {
      return localStorage.getItem(SCRATCH_NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<ScratchCheck | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [ownerClaiming, setOwnerClaiming] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [issued, setIssued] = useState<StoredCode | null>(() => loadStoredCode());
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const code = issued && issued.exp > Date.now() ? issued.code : "";

  useEffect(() => {
    let alive = true;
    void fetchRxConfig().then((c) => {
      if (alive) setConfig(c);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    try {
      if (scratchName) localStorage.setItem(SCRATCH_NAME_KEY, scratchName);
      else localStorage.removeItem(SCRATCH_NAME_KEY);
    } catch {
      /* ignore */
    }
  }, [scratchName]);

  useEffect(() => {
    try {
      if (xName) localStorage.setItem(X_NAME_KEY, xName);
      else localStorage.removeItem(X_NAME_KEY);
    } catch {
      /* ignore */
    }
  }, [xName]);

  useEffect(() => {
    try {
      if (issued) localStorage.setItem(CODE_KEY, JSON.stringify(issued));
      else localStorage.removeItem(CODE_KEY);
    } catch {
      /* ignore */
    }
  }, [issued]);

  const projectUrl = config
    ? `https://scratch.mit.edu/projects/${config.scratchId}`
    : "https://scratch.mit.edu/projects/0000000000";

  const scratchOk = !!check && check.ok;
  const xOk = !!xCheck && xCheck.ok;
  const canClaim = (xOk || scratchOk) && !!code && !pro;

  /** A check that reports a dead code clears it locally and
   *  tells the user to issue a fresh one. */
  const noteCodeState = (state?: string) => {
    if (!state || state === "ok") return;
    setIssued(null);
    if (state === "expired") {
      setCodeError(t("コードの有効期限が切れています。新しいコードを発行してください。"));
    } else if (state === "used") {
      setCodeError(t("このコードは既に使われています。新しいコードを発行してください。"));
    } else {
      setCodeError(t("コードが見つかりません。新しいコードを発行してください。"));
    }
  };

  const runIssueCode = async () => {
    if (issuing) return;
    setIssuing(true);
    setIssueError(null);
    setCodeError(null);
    try {
      const res = await issueRxCode();
      setIssued({ code: res.code, exp: res.exp });
      // Earlier check results were about a previous code.
      setXCheck(null);
      setCheck(null);
    } catch {
      setIssueError(t("コードを発行できませんでした（通信環境をご確認ください）"));
    } finally {
      setIssuing(false);
    }
  };

  const runXCheck = async () => {
    if (!xName.trim() || !code || xChecking) return;
    setXChecking(true);
    setXCheckError(null);
    try {
      const result = await checkX(xName, code);
      setXCheck(result);
      noteCodeState(result.codeState);
    } catch {
      setXCheck(null);
      setXCheckError(t("確認できませんでした（通信環境をご確認ください）"));
    } finally {
      setXChecking(false);
    }
  };

  const runCheck = async () => {
    if (!scratchName.trim() || !code || checking) return;
    setChecking(true);
    setCheckError(null);
    try {
      const result = await checkScratch(scratchName, code);
      setCheck(result);
      noteCodeState(result.codeState);
    } catch {
      setCheck(null);
      setCheckError(t("確認できませんでした（通信環境をご確認ください）"));
    } finally {
      setChecking(false);
    }
  };

  const runClaim = async () => {
    if (!canClaim || claiming) return;
    setClaiming(true);
    setClaimError(null);
    try {
      await claimRxTasks({ xName, scratchName, code });
      setIssued(null);
      onUnlocked?.();
    } catch {
      setClaimError(
        t("有効化できませんでした。タスクの状態を確認して、もう一度お試しください。"),
      );
    } finally {
      setClaiming(false);
    }
  };

  const runOwnerClaim = async () => {
    if (ownerClaiming) return;
    setOwnerClaiming(true);
    setOwnerError(null);
    const ok = await claimRxOwner();
    if (ok) {
      onUnlocked?.();
    } else {
      setOwnerError(t("所有者としての有効化に失敗しました（通信環境をご確認ください）"));
    }
    setOwnerClaiming(false);
  };

  const isOwnerAccount = !!session && session.accountId.toLowerCase() === "yourownername";

  return (
    <div className="flex flex-col gap-3 text-slate-800 dark:text-slate-100">
      <div className="rounded-2xl bg-gradient-to-br from-amber-500/15 via-white to-violet-500/10 p-4 ring-1 ring-slate-200 dark:from-amber-500/20 dark:via-slate-800 dark:to-violet-500/10 dark:ring-slate-700">
        <h2 className="text-base font-bold">{<I18nText jp={"Pro"} />}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t(
            "Pro になると、YouTube・TikTok の1日の視聴上限がなくなり、Muse などの Pro 限定機能が使えます。アカウント登録は不要で、下のタスクを達成するとこの端末で Pro が有効になります。",
          )}
        </p>
        <div className="mt-3 rounded-xl bg-white/80 p-3 ring-1 ring-slate-200 dark:bg-slate-800/80 dark:ring-slate-700">
          {!ready ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("Pro の状態を確認しています…")}
            </p>
          ) : pro ? (
            <div className="text-xs leading-relaxed">
              <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {<I18nText jp={"Pro が有効です"} />}
              </p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                {t("種別")}:{" "}
                {rxState.kind === "o"
                  ? t("所有者")
                  : rxState.kind === "t"
                    ? rxState.sub === "adgate"
                      ? t("広告（24時間）")
                      : t("タスク達成")
                    : (rxState.kind ?? "—")}
                {rxState.sub && rxState.sub !== "adgate" ? `（${rxState.sub}）` : ""}
              </p>
              {rxState.exp ? (
                <p className="text-slate-500 dark:text-slate-400">
                  {t("有効期限")}: {expLabel(rxState.exp)}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("現在は無料プランです。下のタスクのどちらか一方を達成すると Pro を有効化できます。")}
            </p>
          )}
        </div>
      </div>

      {/* One-time code (needed by both tasks) */}
      {!pro && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <h3 className="text-sm font-bold">{t("認証コード")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "タスクの確認には認証コードが必要です。まずコードを発行して、そのコードを X のリプライ文や Scratch のコメントに入れて投稿してください。コードは発行から30分間・1回だけ使えます。",
            )}
          </p>
          {code ? (
            <div className="mt-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("このコードを、そのまま投稿文に入れてください：")}
              </p>
              <p className="mt-1 select-all rounded-xl bg-slate-900 px-4 py-3 text-center font-mono text-2xl font-bold tracking-widest text-white dark:bg-slate-950">
                {code}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {issued ? (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {t("有効期限")}: {expLabel(issued.exp)}
                  </span>
                ) : null}
                <button
                  type="button"
                  disabled={issuing}
                  onClick={() => void runIssueCode()}
                  className="rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600"
                >
                  {issuing ? t("発行中…") : t("再発行する")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={issuing}
              onClick={() => void runIssueCode()}
              className="mt-3 rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-500 disabled:opacity-40"
            >
              {issuing ? t("発行中…") : t("認証コードを発行する")}
            </button>
          )}
          {issueError && (
            <p className="mt-2 text-xs font-medium text-red-500">{issueError}</p>
          )}
          {codeError && (
            <p className="mt-2 text-xs font-medium text-red-500">{codeError}</p>
          )}
        </div>
      )}

      {/* Task 1: X */}
      <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
        <h3 className="text-sm font-bold">{t("タスク 1: X で応援する")}</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t(
            "対象のポストに「いいね」をして、認証コードを本文に入れて「リプライ」してください。リプライはサーバ側で確認されます。",
          )}
        </p>
        {config ? (
          <p className="mt-2">
            <a
              href={config.taskUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-sky-600 underline dark:text-sky-400"
            >
              <span className="inline-flex items-center gap-1">{t("対象ポストを X で開く")} <LucideGlyph name="external-link" size={12} /></span>
            </a>
          </p>
        ) : (
          <p className="mt-2 text-xs text-slate-400">{t("読み込み中…")}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={xName}
            onChange={(e) => {
              setXName(e.target.value);
              setXCheck(null);
            }}
            placeholder={t("あなたの X ユーザー名")}
            className="min-w-0 flex-1 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:ring-slate-600"
          />
          <button
            type="button"
            disabled={!xName.trim() || !code || xChecking}
            onClick={() => void runXCheck()}
            className="rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-500 disabled:opacity-40"
          >
            {xChecking ? t("確認中…") : t("確認する")}
          </button>
        </div>
        {xCheckError && (
          <p className="mt-2 text-xs font-medium text-red-500">{xCheckError}</p>
        )}
        {xCheck && (
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed">
            <li className="flex items-center gap-2">
              <Mark ok={xCheck.codeFound} />
              <span>{t("コード入りのリプライをした")}</span>
            </li>
          </ul>
        )}
      </div>

      {/* Task 2: Scratch */}
      <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
        <h3 className="text-sm font-bold">{t("タスク 2: Scratch で応援する")}</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t(
            "対象の作品に、認証コードを入れてコメントしてください。あわせて「お気に入り（星）」「いいね（ハート）」「5つ以上のスタジオ入り」もしてもらえると嬉しいです（任意です）。",
          )}
        </p>
        <p className="mt-2">
          <a
            href={projectUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-sky-600 underline dark:text-sky-400"
          >
            <span className="inline-flex items-center gap-1">{t("対象の作品を Scratch で開く")} <LucideGlyph name="external-link" size={12} /></span>
          </a>
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={scratchName}
            onChange={(e) => {
              setScratchName(e.target.value);
              setCheck(null);
            }}
            placeholder={t("あなたの Scratch ユーザー名")}
            className="min-w-0 flex-1 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:ring-slate-600"
          />
          <button
            type="button"
            disabled={!scratchName.trim() || !code || checking}
            onClick={() => void runCheck()}
            className="rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-500 disabled:opacity-40"
          >
            {checking ? t("確認中…") : t("確認する")}
          </button>
        </div>
        {checkError && <p className="mt-2 text-xs font-medium text-red-500">{checkError}</p>}
        {check && (
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed">
            <li className="flex items-center gap-2">
              <Mark ok={check.codeFound} />
              <span>{t("コード入りのコメントをした")}</span>
            </li>
          </ul>
        )}
      </div>

      {/* Ad gate (2026-12-13): a third unlock path, shown only
          when at least one locker tier has a URL. Visitors pick a
          tier (the safety-leaning one is the default); the chosen
          locker opens in a new tab and lands on the relay's
          /rx/adgate, which redirects back with a 24 h token in
          ?rxpass= — lib/rx stores it on arrival, so there is
          nothing to press here afterwards. High tiers additionally
          show a safety note about spin tasks and look-alike sites.
          First-time visitors pass through the AdGateIntroModal
          walkthrough before the locker opens (2026-12-15). */}
      {!pro && adTier && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <h3 className="text-sm font-bold">{t("広告を見て有効化する")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "広告ゲートを通過すると、この端末で24時間 Pro が有効になります。通過したときにはサプライズがあります。3回ごとに上位賞が確定します。",
            )}
          </p>
          <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label={t("広告ゲートを開く")}>
            {adTiers.map((tier) => {
              const selected = tier.id === adTier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAdTierId(tier.id)}
                  className={`rounded-xl px-3 py-2 text-left ring-1 transition ${
                    selected
                      ? "bg-emerald-50 ring-emerald-500 dark:bg-emerald-500/10"
                      : "bg-white/40 ring-slate-200 hover:ring-slate-300 dark:bg-white/5 dark:ring-slate-700"
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-semibold">
                    <span
                      aria-hidden
                      className={`inline-block h-2.5 w-2.5 rounded-full ring-2 ${
                        selected ? "bg-emerald-500 ring-emerald-500" : "bg-transparent ring-slate-300 dark:ring-slate-600"
                      }`}
                    />
                    {t(tier.name)}
                  </span>
                  <span className="mt-0.5 block pl-[18px] text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {t(tier.description)}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              if (hasSeenAdGateIntro()) {
                openAdGate(adTier);
              } else {
                setIntroTier(adTier);
              }
            }}
            className="mt-3 inline-block min-h-10 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500"
          >
            <span className="inline-flex items-center gap-1">{t("広告ゲートを開く")} <LucideGlyph name="external-link" size={12} /></span>
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
            {t("単価の高い広告ほど、お礼のサプライズでレア以上が出やすくなります。いちばん高いティアでは、ほぼ確実にレア以上です。")}
          </p>
          {adTier.caution && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30">
              {t(
                "タスクにはスピンなどのミニゲームが含まれます。スピン等が終わったあと、怪しく見えるサイトへ移動することがありますが、安全な広告ページです。移動したら、すぐに Web OS に戻ってきてください。通常の動画広告は安全です。",
              )}
            </p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
            {t("広告のページから戻ると、自動で有効化されます。")}
          </p>
        </div>
      )}

      {introTier && (
        <AdGateIntroModal tier={introTier} onClose={() => setIntroTier(null)} />
      )}

      {/* Claim */}
      {!pro && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <button
            type="button"
            disabled={!canClaim || claiming}
            onClick={() => void runClaim()}
            className="w-full rounded-full bg-amber-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-400 disabled:opacity-40"
          >
            {claiming ? t("有効化しています…") : t("Pro を有効化")}
          </button>
          {!canClaim && (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              {t("タスク 1 か タスク 2 の確認が取れると押せるようになります。")}
            </p>
          )}
          {claimError && <p className="mt-2 text-xs font-medium text-red-500">{claimError}</p>}
        </div>
      )}

      {/* Owner (YourOwnerName cloud session only) */}
      {isOwnerAccount && !pro && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <h3 className="text-sm font-bold">{t("所有者（YourOwnerName）")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("YourOwnerName としてログイン中です。タスクなしで Pro を有効化できます。")}
          </p>
          <button
            type="button"
            disabled={ownerClaiming}
            onClick={() => void runOwnerClaim()}
            className="mt-3 rounded-full bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-violet-500 disabled:opacity-40"
          >
            {ownerClaiming ? t("有効化しています…") : t("所有者として Pro を有効化")}
          </button>
          {ownerError && <p className="mt-2 text-xs font-medium text-red-500">{ownerError}</p>}
        </div>
      )}
    </div>
  );
}

export default RxUnlockPanel;
