import { useEffect, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";

import { t } from "../lib/i18n";
import "./i18n/RxPanel";
import {
  visibleAdGateTiers,
  checkScratch,
  claimRxOwner,
  claimRxTasks,
  fetchRxConfig,
  getAdGatePassExp,
  getRxState,
  hasAdGatePass,
  issueRxCode,
  scratchTaskComplete,
  SCRATCH_STUDIO_TARGET,
  useRx,
  type RxConfig,
  type ScratchCheck,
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
 * What it does (pro-tier spec; gate changed 2026-12-30 by owner
 * decision 「1. 両方必須。広告だけでは Pro にしない。」): Pro needs NO
 * account. TWO things are required TOGETHER:
 *
 *  1. the ad gate — passing an ad locker returns the visitor via the
 *     relay's /rx/adgate with a 24-hour AD-GATE PASS token, which
 *     lib/rx verifies and stores in its own slot — apart from the Pro
 *     token — and proves the pass (`hasAdGatePass`). It is NOT Pro:
 *     passing the ad gate alone leaves the device on the free plan;
 *  2. the Scratch task — on the configured project: a comment
 *     carrying the one-time code, the project favorited (star),
 *     loved (heart), and placed in the required number of studios
 *     (studioTarget, default 6). All of these are MANDATORY
 *     (previously the favorite / love / studios were optional
 *     copy only, and the coded comment alone passed).
 *
 * Both are checked on the relay (/rx/check); the claim
 * (/rx/claim) sends the ad-gate pass token in x-rx-token and is
 * refused without it ("adgate_required") and without a complete
 * Scratch task ("tasks_incomplete"). Pro is granted ONLY when the
 * claim succeeds. The panel's claim button unlocks only when the
 * ad gate has been passed AND every Scratch item holds AND the
 * code is live and unused.
 *
 * While the cloud session belongs to the owner account, an owner
 * button (claimRxOwner) offers the same entitlement without the
 * tasks.
 *
 * A visitor holding only the 24-hour ad-gate pass sees a
 * "passed, not yet Pro" state here and keeps the task steps so
 * they can complete the Scratch task and claim Pro. A 24-hour pass
 * bought with supporter points (local pass) and existing task /
 * owner tokens are unaffected.
 */

const SCRATCH_NAME_KEY = "webos.rx.scratchName";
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

  // 2026-12-30 gate (owner decision: 「両方必須。広告だけでは Pro に
  // しない。」): Pro needs BOTH the ad-gate pass AND every Scratch item.
  // The ad-gate pass is not Pro by itself — `pro` is true only for a
  // real Pro token (Scratch task / owner). A visitor holding just the
  // ad-gate pass sees the "passed, not yet Pro" state below and keeps
  // the task steps until the claim succeeds. Owner / task tokens and
  // the local point pass are unchanged.
  const showTasks = !pro;
  const studioTarget =
    check && typeof check.studioTarget === "number" && check.studioTarget > 0
      ? check.studioTarget
      : SCRATCH_STUDIO_TARGET;
  const scratchOk = scratchTaskComplete(check);
  const adGatePass = hasAdGatePass();
  const adGatePassExp = getAdGatePassExp();
  const adGateOk = adGatePass || check?.adGate === true;
  const canClaim = scratchOk && adGateOk && !!code && !pro;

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
      if (issued) localStorage.setItem(CODE_KEY, JSON.stringify(issued));
      else localStorage.removeItem(CODE_KEY);
    } catch {
      /* ignore */
    }
  }, [issued]);

  const projectUrl = config
    ? `https://scratch.mit.edu/projects/${config.scratchId}`
    : "https://scratch.mit.edu/projects/0000000000";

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
      setCheck(null);
    } catch {
      setIssueError(t("コードを発行できませんでした（通信環境をご確認ください）"));
    } finally {
      setIssuing(false);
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
      await claimRxTasks({ scratchName, code });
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
            "Pro になると、YouTube・TikTok の1日の視聴上限がなくなり、Muse などの Pro 限定機能が使えます。アカウント登録は不要で、下の「広告ゲートの通過」と「Scratch タスク」の両方を満たすとこの端末で Pro が有効になります。広告ゲートだけでは Pro になりません。",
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
                    ? t("タスク達成")
                    : (rxState.kind ?? "—")}
                {rxState.sub ? `（${rxState.sub}）` : ""}
              </p>
              {rxState.exp ? (
                <p className="text-slate-500 dark:text-slate-400">
                  {t("有効期限")}: {expLabel(rxState.exp)}
                </p>
              ) : null}
            </div>
          ) : adGatePass ? (
            <div className="text-xs leading-relaxed">
              <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
                {t("広告ゲートは通過済みです（Pro はまだ有効ではありません）")}
              </p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                {t(
                  "広告ゲートの通過は確認できましたが、広告ゲートだけでは Pro になりません。続けて Scratch タスクを達成して「Pro を有効化」を押すと、この端末で Pro が有効になります。",
                )}
              </p>
              {adGatePassExp ? (
                <p className="text-slate-500 dark:text-slate-400">
                  {t("広告ゲート通過の有効期限")}: {expLabel(adGatePassExp)}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("現在は無料プランです。「広告ゲートの通過」と「Scratch タスク」の両方を満たすと Pro を有効化できます。")}
            </p>
          )}
        </div>
      </div>

      {/* One-time code (needed for the Scratch task) */}
      {showTasks && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <h3 className="text-sm font-bold">{t("認証コード")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "タスクの確認には認証コードが必要です。まずコードを発行して、そのコードを Scratch のコメントに入れて投稿してください。コードは発行から30分間・1回だけ使えます。",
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

      {/* Scratch task (2026-12-30 owner instruction): the ONLY task
          route, and every item is now mandatory — favorite (star),
          love (heart), studio target, and the coded comment. The
          claim also needs the ad-gate pass (see the claim section).
          The former X task no longer counts (the relay rejects an
          xName-only request). */}
      {showTasks && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <h3 className="text-sm font-bold">{t("Scratch タスク（必須）")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "対象の作品を「お気に入り（星）」にして「いいね（ハート）」を押し、{n}つ以上のスタジオに入れて、さらに認証コードを入れたコメントをしてください。すべて必須です。",
              { n: studioTarget },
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
            <>
              <ul className="mt-3 space-y-1.5 text-xs leading-relaxed">
                <li className="flex items-center gap-2">
                  <Mark ok={check.favorite} />
                  <span>{t("お気に入り（星）を付けた")}</span>
                </li>
                <li className="flex items-center gap-2">
                  <Mark ok={check.love} />
                  <span>{t("いいね（ハート）を付けた")}</span>
                </li>
                <li className="flex items-center gap-2">
                  <Mark ok={check.studios >= studioTarget} />
                  <span>{t("スタジオ入り")}: {check.studios} / {studioTarget}</span>
                </li>
                <li className="flex items-center gap-2">
                  <Mark ok={check.codeFound} />
                  <span>{t("コード入りのコメントをした")}</span>
                </li>
              </ul>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
                {t("※ いいねは作品全体の love 数をもとに判定されます。")}
              </p>
            </>
          )}
        </div>
      )}

      {/* Ad gate (2026-12-13; condition ① since 2026-12-30, owner
          decision 「広告だけでは Pro にしない」): shown only when at
          least one locker tier has a URL. Passing the locker lands on
          the relay's /rx/adgate, which redirects back with a 24 h
          AD-GATE PASS token in ?rxpass= — lib/rx verifies it and
          stores it apart from the Pro token; it is the proof of the
          ad-gate condition the claim requires and grants NO Pro by
          itself. High tiers show an extra safety note. First-time
          visitors pass through the AdGateIntroModal walkthrough first
          (2026-12-15). */}
      {showTasks && adTier && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <h3 className="text-sm font-bold">{t("① 広告ゲートを通過する")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "広告ゲートを通過すると、サポーターポイントとおみくじの抽選チャンスがもらえます（3回に1回は上位賞以上が確定）。限定壁紙や隠しアプリ「サポーターの小部屋」が当たることもあります。広告ゲートだけでは Pro になりません。",
            )}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t("Pro の有効化には、広告ゲートの通過に加えて Scratch タスクの達成も必要です。")}
          </p>
          <p className={`mt-2 rounded-lg px-3 py-2 text-[11px] font-medium ring-1 ${adGateOk ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30" : "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-slate-700"}`}>
            <span className="mr-1 inline-flex align-middle"><Mark ok={adGateOk} /></span>
            {adGateOk
              ? t("広告ゲートは通過済みです。Pro にするには Scratch タスクも達成してください。")
              : t("広告ゲートはまだ通過していません。下の「広告ゲートを開く」から通過してください。")}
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
          {/* 2026-12-30: short reassurance right under the button. */}
          <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            {t("無料・登録なし・すぐ戻る")}
          </p>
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
      {showTasks && (
        <div className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
          <ul className="mb-3 space-y-1.5 text-xs leading-relaxed">
            <li className="flex items-center gap-2">
              <Mark ok={adGateOk} />
              <span>{t("広告ゲートの通過")}</span>
            </li>
            <li className="flex items-center gap-2">
              <Mark ok={scratchOk} />
              <span>{t("Scratch タスク（お気に入り・いいね・スタジオ・コード入りコメント）")}</span>
            </li>
          </ul>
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
              {t("①広告ゲートの通過と ②Scratch タスクの全項目がそろうと押せるようになります。")}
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
