import { useEffect, useMemo, useRef, useState } from "react";
import { APPS } from "./registry";

import { t } from "../lib/i18n";
import { classifyRelayError, relayErrorHeadline } from "../lib/relayError";
import "./i18n/FeedbackApp";
/**
 * Feedback (2026-11-26, user request): a first-party app for sending
 * improvement notes about Web OS itself. Notes POST to the relay
 * Worker's /feedback endpoint, which stores them in KV; the agent
 * maintaining Web OS reads them back (GET /feedback with the
 * x-feedback-key header — see web-os-renovation-progress) and fixes
 * them on a 6-hour cycle. The user's own sent history is kept in
 * localStorage so they can see what they already reported.
 */

import { gateFetch, relayEndpoint } from "../lib/proxyGate";
import { deviceHash } from "../lib/feedbackReplies";
import { runningBuildId } from "../lib/appUpdates";
import { RATING_STEPS, clearRatings, ratingStep, useAppRatings } from "../lib/appRatings";
import { LucideGlyph, StarRating } from "../components/AppIcon";
import { flushPendingRatings } from "../lib/ratingSync";
import { I18nText } from "../components/I18nText";
import { trackFeedbackOpen, trackFeedbackSubmit } from "../lib/activityAnalytics";

/** The relay host is the proxy-gate issuer (lib/proxyGate). */
const RELAY_FEEDBACK_URL = relayEndpoint("/feedback");
const HISTORY_KEY = "webos.feedback.history.v1";

type HistoryEntry = {
  ts: number;
  appId: string;
  appTitle: string;
  text: string;
  category?: string;
  priority?: string;
  hasImage?: boolean;
};

type DraftEntry = { ts: number; appId: string; text: string };

const DRAFT_KEY = "webos.feedback.draft";
const DRAFTS_KEY = "webos.feedback.drafts";
const DRAFT_META_KEY = "webos.feedback.draftmeta.v1";

type DraftMeta = { appId: string; category: string; priority: string };

function loadDraftMeta(): DraftMeta | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_META_KEY) ?? "null") as DraftMeta | null;
    if (parsed && typeof parsed.appId === "string" && typeof parsed.category === "string" && typeof parsed.priority === "string") return parsed;
    return null;
  } catch {
    return null;
  }
}

// i18n census registration for dynamically looked-up template labels.
const FEEDBACK_I18N_KEYS = [t("不具合の報告")];
void FEEDBACK_I18N_KEYS;

const TEMPLATES: { id: string; label: string; body: string }[] = [
  { id: "bug", label: "不具合の報告", body: "【起きたこと】\n\n【操作の手順】\n1. \n2. \n\n【期待した動作】\n" },
  { id: "wish", label: "機能の要望", body: "【ほしい機能】\n\n【あると嬉しい理由】\n" },
  { id: "slow", label: "重い・遅い", body: "【重かった場面】\n\n【だいたいの重さ】（例：開くまで10秒くらい）\n" },
  { id: "other", label: "その他", body: "" },
];

function loadDrafts(): DraftEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "[]") as DraftEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

/** Resize a picked image to max 800px on its long edge and encode as JPEG (quality 0.72). Wave 11: the edge was 1280px; 800px keeps feedback attachments light for the receiving side. */
async function fileToResizedDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image load failed"));
      el.src = url;
    });
    const maxEdge = 800;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    // Small images that are already a compact data-URL-friendly type keep flow simple:
    // still go through canvas for a uniform JPEG result unless scale is 1 and file is small.
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.72);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function FeedbackApp() {
  const [appId, setAppId] = useState<string>(() => loadDraftMeta()?.appId ?? "general");
  const [text, setText] = useState(() => { try { return localStorage.getItem(DRAFT_KEY) ?? ""; } catch { return ""; } });
  const [sending, setSending] = useState(false);

  // Activity analytics (2026-12-29): feedback app opened.
  useEffect(() => {
    trackFeedbackOpen();
  }, []);
  const [status, setStatus] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [category, setCategory] = useState(() => loadDraftMeta()?.category ?? "bug");
  const [priority, setPriority] = useState(() => loadDraftMeta()?.priority ?? "normal");
  const [confirming, setConfirming] = useState(false);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmClearRatings, setConfirmClearRatings] = useState(false);
  const [histQuery, setHistQuery] = useState("");
  const [histApp, setHistApp] = useState("all");
  const [drafts, setDrafts] = useState<DraftEntry[]>(() => loadDrafts());
  const [copied, setCopied] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const onPickImage = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      setImage(dataUrl);
    } catch {
      setStatus(t("画像を読み込めませんでした"));
    }
  };

  // Draft autosave (new key webos.feedback.draft only).
  useEffect(() => {
    try {
      if (text) localStorage.setItem(DRAFT_KEY, text);
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* ignore */ }
  }, [text]);

  // Draft meta autosave: the selected app / category / priority are
  // kept together with the draft text, so reopening the app restores
  // the whole form, not just the body.
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_META_KEY, JSON.stringify({ appId, category, priority } satisfies DraftMeta));
    } catch { /* ignore */ }
  }, [appId, category, priority]);

  // Any edit after the send-confirmation panel opens invalidates it,
  // so what gets sent is always exactly what was last confirmed.
  useEffect(() => {
    setConfirming(false);
  }, [text, appId, category, priority, image]);

  const saveDrafts = (next: DraftEntry[]) => {
    setDrafts(next);
    try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(next.slice(0, 20))); } catch { /* ignore */ }
  };

  const personalInfoWarning = (() => {
    if (/\S+@\S+\.\S+/.test(text)) return t("メールアドレスらしき文字列が含まれています");
    if (/\d{2,4}-\d{2,4}-\d{4}/.test(text) || /\d{10,11}/.test(text.replace(/[^\d]/g, ""))) return t("電話番号らしき文字列が含まれています");
    return "";
  })();
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  // Duplicate guard for the confirmation panel: same body already sent
  // for the same target app from this device.
  const duplicateEntry = text.trim()
    ? history.find((h) => h.appId === appId && h.text === text.trim())
    : undefined;

  const appOptions = useMemo(
    () =>
      [...APPS]
        .sort((a, b) => a.title.localeCompare(b.title, "ja"))
        .map((a) => ({ id: a.id, title: a.title })),
    [],
  );

  // Per-app ratings (lib/appRatings): collected by the shell's
  // rating prompt, stored on-device AND delivered to the relay by
  // lib/ratingSync (kind:"rating", separate from improvement
  // notes). This section aggregates and displays the local copy;
  // entries still waiting for delivery are counted below.
  const ratings = useAppRatings();
  const pendingRatingCount = useMemo(
    () => ratings.filter((r) => typeof r.id === "string" && r.sent !== true).length,
    [ratings],
  );
  // Opening this app is a natural retry point for queued ratings.
  useEffect(() => {
    void flushPendingRatings();
  }, []);
  const ratingTitle = (appId: string) =>
    appOptions.find((a) => a.id === appId)?.title ?? appId;
  const ratingSummary = useMemo(() => {
    const byApp = new Map<string, { count: number; sum: number; dist: Record<number, number> }>();
    for (const r of ratings) {
      const entry = byApp.get(r.appId) ?? { count: 0, sum: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
      entry.count += 1;
      entry.sum += r.score;
      entry.dist[r.score] = (entry.dist[r.score] ?? 0) + 1;
      byApp.set(r.appId, entry);
    }
    return [...byApp.entries()]
      .map(([appId, v]) => ({ appId, avg: v.sum / v.count, ...v }))
      .sort((a, b) => b.count - a.count || b.avg - a.avg);
  }, [ratings]);
  const recentRatings = useMemo(
    () => [...ratings].sort((a, b) => b.at - a.at).slice(0, 20),
    [ratings],
  );

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
    } catch {
      /* storage full/blocked — history is a nicety, not the channel */
    }
  }, [history]);

  const submit = async () => {
    const note = text.trim();
    if (!note || sending) return;
    setSending(true);
    setStatus(t("送信しています…"));
    const title =
      appId === "general"
        ? t("Web OS 全体")
        : appOptions.find((a) => a.id === appId)?.title ?? appId;
    try {
      // 2026-12-31 owner report: every flavor (incl. the public
      // InstaBox/home build) sends through the relay /feedback data
      // route below — the old 「この版では送信できません」 early return is gone.
      // Send the whole form (including 種類/困り具合 and the running
      // build id): previously only appId/text/image were sent, so the
      // category and priority the user picked never reached the relay
      // and could not be shown in the developer inbox.
      const buildId = runningBuildId();
      const payload: Record<string, unknown> = {
        // dh lets an owner reply reach this device as a
        // notification (lib/feedbackReplies); omitted if hashing
        // is unavailable, the note itself still sends.
        dh: await deviceHash().catch(() => undefined),
        appId,
        text: note,
        category,
        priority,
        ...(buildId ? { buildId } : {}),
        ...(image ? { image } : {}),
      };
      const res = await gateFetch(RELAY_FEEDBACK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      trackFeedbackSubmit();
      setHistory((h) => [{ ts: Date.now(), appId, appTitle: title, text: note, category, priority, ...(image ? { hasImage: true } : {}) }, ...h]);
      setConfirming(false);
      setText("");
      setImage(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setStatus(t("送信しました。ありがとうございます！ 内容は定期的に確認して改善します。"));
    } catch (err) {
      // Show WHY it failed (HTTP status / timeout / owner gate) instead
      // of a single generic connection hint.
      const info = classifyRelayError(err);
      setStatus(
        t(
          `送信できませんでした（${relayErrorHeadline(info, "feedback")}）。文章は残してありますので、時間をおいてもう一度お試しください。`,
        ),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="rounded-2xl bg-gradient-to-br from-sky-500/15 via-white to-violet-500/10 p-4 ring-1 ring-slate-200 dark:from-sky-500/20 dark:via-slate-800 dark:to-violet-500/10 dark:ring-slate-700">
        <h2 className="text-base font-bold">{<I18nText jp={"フィードバック"} />}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t("Web OS の改善点を送ってください。送られた内容は開発側が定期的に確認して、直せるものから直していきます。 個人情報（パスワードなど）は書かないでください。")}</p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded-full bg-white/80 px-2 py-0.5 font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200">{t("送信履歴 {count} 件", { count: history.length })}</span>
          <span className="rounded-full bg-white/80 px-2 py-0.5 font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200">{t("下書き {count} 件", { count: drafts.length })}</span>
        </div>
      </div>

      <div className="rounded-2xl bg-white/60 p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
            <LucideGlyph name="star" size={12} color="#f59e0b" /> {t("アプリ評価")}</h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{ratings.length} {t("件")}</span>
          <span className="ml-auto flex gap-1.5">
            {confirmClearRatings ? (
              <>
                <button type="button" onClick={() => { clearRatings(); setConfirmClearRatings(false); }} className="rounded-full bg-red-500 px-3 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-red-400">{t("本当に削除する")}</button>
                <button type="button" onClick={() => setConfirmClearRatings(false)} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:ring-slate-700">{t("やめる")}</button>
              </>
            ) : (
              <button type="button" disabled={ratings.length === 0} onClick={() => setConfirmClearRatings(true)} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-red-500 shadow-sm ring-1 ring-slate-200 hover:bg-red-50 disabled:opacity-40 dark:bg-slate-800 dark:ring-slate-700">{t("評価をすべて削除")}</button>
            )}
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t("アプリを使っているときに表示される評価カードの集計です。評価は開発者に送信され、この端末にも保存されます。")}</p>
        {pendingRatingCount > 0 && (
          <p className="mt-1 text-[11px] font-medium leading-relaxed text-amber-600 dark:text-amber-400">
            {t("未送信の評価が {count} 件あります。オンラインになると自動で送られます。", { count: pendingRatingCount })}</p>
        )}
        {ratings.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("まだ評価はありません。アプリを使っていると、ときどき評価カードが出ます。")}</p>
        ) : (
          <>
            <ul className="mt-2 flex flex-col gap-2">
              {ratingSummary.map((s) => (
                <li key={s.appId} className="rounded-xl bg-white px-3 py-2 text-xs shadow-sm ring-1 ring-slate-100 dark:bg-slate-800 dark:ring-slate-700">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                      {ratingTitle(s.appId)}
                    </span>
                    <span className="font-bold text-amber-600 dark:text-amber-400">
                      {t("平均 {score} / 5", { score: s.avg.toFixed(1) })}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{s.count} {t("件")}</span>
                    <span className="ml-auto flex flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {RATING_STEPS.map((step) => (
                        <span key={step.score} className="rounded-full bg-slate-50 px-2 py-0.5 ring-1 ring-slate-100 dark:bg-slate-700/50 dark:ring-slate-600">
                          <StarRating score={step.score} size={10} /> {t(step.label)} {s.dist[step.score] ?? 0}
                        </span>
                      ))}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <h4 className="mt-3 text-[11px] font-bold text-slate-500 dark:text-slate-400">{t("最近の評価")}</h4>
            <ul className="mt-1.5 flex flex-col gap-1">
              {recentRatings.map((r, i) => {
                const step = ratingStep(r.score);
                return (
                  <li key={`${r.at}-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] shadow-sm ring-1 ring-slate-100 dark:bg-slate-800 dark:ring-slate-700">
                    <StarRating score={step.score} size={12} />
                    <span className="font-semibold">{t(step.label)}</span>
                    <span className="text-slate-500 dark:text-slate-400">{ratingTitle(r.appId)}</span>
                    <span className="ml-auto text-slate-500 dark:text-slate-400">{new Date(r.at).toLocaleString("ja-JP")}</span>
                    {r.comment && (
                      <span className="w-full whitespace-pre-wrap leading-relaxed text-slate-500 dark:text-slate-400">
                        <LucideGlyph name="messages-square" size={12} /> {r.comment}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("対象のアプリ")}<select
          value={appId}
          onChange={(e) => setAppId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-normal outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800"
        >
          <option value="general">{t("Web OS 全体")}</option>
          {appOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("改善点・困っていること")}<textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          maxLength={4000}
          placeholder={t("例：ブラウザで○○のサイトを開くと真っ白になります／△△アプリに××機能がほしいです")}
          className="resize-y rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-normal outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800"
        />
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold">{t("画像を添付")}</span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="text-xs"
          onChange={(e) => void onPickImage(e.target.files?.[0])}
        />
        {image && (
          <div className="flex flex-col gap-2">
            <img src={image} alt={t("添付画像のプレビュー")} className="max-h-48 w-auto max-w-full rounded-lg object-contain ring-1 ring-slate-200 dark:ring-slate-700" />
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{t("添付画像")}（{t("約")} {Math.round(image.length / 1024)} KB）</span>
              <button
                type="button"
                className="rounded-full bg-white px-3 py-1 font-medium text-red-500 shadow-sm ring-1 ring-slate-200 hover:bg-red-50 dark:bg-slate-800 dark:ring-slate-700"
                onClick={() => { setImage(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
              >
                {t("画像を削除")}</button>
            </div>
          </div>
        )}
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{t("画像は1枚まで添付できます。送信時に自動で縮小されます。")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t("書き出しテンプレート")}</span>
        {TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => { setCategory(tpl.id); if (tpl.body) setText(tpl.body); }}
            className="rounded-full bg-white px-3 py-1.5 text-[11px] font-medium shadow-sm ring-1 ring-slate-200 hover:bg-sky-50 dark:bg-slate-800 dark:ring-slate-700 dark:hover:bg-slate-700"
          >
            {t(tpl.label)}</button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("種類")}<select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-normal outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800">
            <option value="bug">{t("不具合")}</option>
            <option value="wish">{t("機能の要望")}</option>
            <option value="slow">{t("重い・遅い")}</option>
            <option value="other">{t("その他")}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("困り具合")}<select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-normal outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800">
            <option value="high">{t("困っている（優先してほしい）")}</option>
            <option value="normal">{t("ふつう")}</option>
            <option value="low">{t("いつかでよい")}</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{text.length} {t("文字")} / {text ? text.split("\n").length : 0} {t("行")} / {wordCount} {t("語")}</span>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">{t("下書きは自動保存されます")}</span>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20">{t("対象アプリ・種類・困り具合も一緒に保存されます")}</span>
        <button type="button" onClick={() => { if (text.trim()) saveDrafts([{ ts: Date.now(), appId, text }, ...drafts]); }} className="rounded-full bg-white px-3 py-1 font-medium shadow-sm ring-1 ring-slate-200 hover:bg-sky-50 dark:bg-slate-800 dark:ring-slate-700">
          {t("下書きとして名前を付けて残す")}</button>
        {personalInfoWarning && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">⚠️ {personalInfoWarning}</span>}
      </div>
      {drafts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {drafts.map((d) => (
            <span key={d.ts} className="inline-flex items-center gap-1 rounded-full bg-white py-1 pl-3 pr-1 text-[11px] shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
              <button type="button" onClick={() => { setText(d.text); setAppId(d.appId); }}>{new Date(d.ts).toLocaleString("ja-JP")} {t("の下書き")}</button>
              <button type="button" aria-label={t("下書きを削除")} className="rounded-full px-1.5 hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => saveDrafts(drafts.filter((x) => x.ts !== d.ts))}>✕</button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={sending || !text.trim()}
          className="rounded-full bg-sky-500 px-5 py-2 text-sm font-bold text-white shadow transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {sending ? t("送信中…") : t("送信する")}
        </button>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{text.length} {t("/ 4000 文字")}</span>
      </div>
      {confirming && !sending && (
        <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-sky-200 dark:bg-slate-800 dark:ring-sky-500/40">
          <h3 className="text-xs font-bold">{t("送信内容の確認")}</h3>
          <dl className="mt-2 flex flex-col gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex gap-2"><dt className="shrink-0 font-semibold">{t("対象のアプリ")}</dt><dd>{appId === "general" ? t("Web OS 全体") : appOptions.find((a) => a.id === appId)?.title ?? appId}</dd></div>
            <div className="flex gap-2"><dt className="shrink-0 font-semibold">{t("種類")}</dt><dd>{t(category === "bug" ? "不具合" : category === "wish" ? "機能の要望" : category === "slow" ? "重い・遅い" : "その他")}</dd></div>
            <div className="flex gap-2"><dt className="shrink-0 font-semibold">{t("困り具合")}</dt><dd>{t(priority === "high" ? "困っている（優先してほしい）" : priority === "low" ? "いつかでよい" : "ふつう")}</dd></div>
            <div className="flex gap-2"><dt className="shrink-0 font-semibold">{t("画像を添付")}</dt><dd>{image ? t("画像あり") : t("画像なし")}</dd></div>
          </dl>
          <p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 px-2.5 py-2 text-xs leading-relaxed dark:bg-slate-900">{text.trim()}</p>
          {duplicateEntry && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] font-semibold leading-relaxed text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              ⚠️ {t("同じ内容を {date} にすでに送信しています。二重送信にならないか確認してください。", { date: new Date(duplicateEntry.ts).toLocaleString("ja-JP") })}</p>
          )}
          {personalInfoWarning && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] font-semibold leading-relaxed text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">⚠️ {personalInfoWarning}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void submit()} className="rounded-full bg-sky-500 px-4 py-1.5 text-xs font-bold text-white shadow transition hover:bg-sky-400">{t("この内容で送信する")}</button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-full bg-white px-4 py-1.5 text-xs font-medium shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:ring-slate-700">{t("もどって直す")}</button>
          </div>
        </div>
      )}
      {status && (
        <p className="rounded-lg bg-white px-3 py-2 text-xs leading-relaxed shadow-sm dark:bg-slate-800">
          {status}
        </p>
      )}

      <div className="mt-2 rounded-2xl bg-white/60 p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
            {t("送信履歴（この端末から送ったもの）")}</h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{history.length} {t("件")}</span>
          <span className="ml-auto flex gap-1.5">
            <button type="button" disabled={history.length === 0} onClick={() => {
              const url = URL.createObjectURL(new Blob([JSON.stringify(history, null, 2)], { type: "application/json" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = "webos-feedback-history.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 4000);
            }} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium shadow-sm ring-1 ring-slate-200 hover:bg-sky-50 disabled:opacity-40 dark:bg-slate-800 dark:ring-slate-700">{t("JSONで保存")}</button>
            {confirmClearHistory ? (
              <>
                <button type="button" onClick={() => { setHistory([]); setConfirmClearHistory(false); }} className="rounded-full bg-red-500 px-3 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-red-400">{t("本当に削除する")}</button>
                <button type="button" onClick={() => setConfirmClearHistory(false)} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:ring-slate-700">{t("やめる")}</button>
              </>
            ) : (
              <button type="button" disabled={history.length === 0} onClick={() => setConfirmClearHistory(true)} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-red-500 shadow-sm ring-1 ring-slate-200 hover:bg-red-50 disabled:opacity-40 dark:bg-slate-800 dark:ring-slate-700">{t("履歴を全削除")}</button>
            )}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={histQuery} onChange={(e) => setHistQuery(e.target.value)} placeholder={t("履歴を検索")} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800" />
          <select value={histApp} onChange={(e) => setHistApp(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800">
            <option value="all">{t("すべてのアプリ")}</option>
            {[...new Set(history.map((h) => h.appId))].map((id) => (
              <option key={id} value={id}>{history.find((h) => h.appId === id)?.appTitle ?? id}</option>
            ))}
          </select>
        </div>
        {copied && <p className="mt-2 text-[11px] text-emerald-600 dark:text-emerald-400">{copied}</p>}
        {history.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("まだ送信履歴はありません。")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {history
              .filter((h) => (histApp === "all" || h.appId === histApp) && (!histQuery.trim() || h.text.includes(histQuery) || h.appTitle.includes(histQuery)))
              .map((h) => (
                <li
                  key={h.ts + h.text.slice(0, 8)}
                  className="rounded-xl bg-white px-3 py-2 text-xs shadow-sm ring-1 ring-slate-100 dark:bg-slate-800 dark:ring-slate-700"
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                      {h.appTitle}
                    </span>
                    {h.category && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">{t(h.category === "bug" ? "不具合" : h.category === "wish" ? "機能の要望" : h.category === "slow" ? "重い・遅い" : "その他")}</span>}
                    {h.priority === "high" && <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-600 dark:bg-red-500/20 dark:text-red-300">{t("優先")}</span>}
                    {h.hasImage && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">{t("画像付き")}</span>}
                    <span>{new Date(h.ts).toLocaleString("ja-JP")}</span>
                    <span className="ml-auto flex gap-1">
                      <button type="button" className="rounded-full bg-slate-100 px-2 py-0.5 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600" onClick={() => { void navigator.clipboard?.writeText(h.text); setCopied(t("履歴をコピーしました")); }}>{t("コピー")}</button>
                      <button type="button" className="rounded-full bg-slate-100 px-2 py-0.5 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600" onClick={() => { setText(h.text); setAppId(h.appId); }}>{t("フォームに戻す")}</button>
                      <button type="button" className="rounded-full bg-slate-100 px-2 py-0.5 text-red-500 hover:bg-red-100 dark:bg-slate-700 dark:hover:bg-slate-600" onClick={() => setHistory((prev) => prev.filter((x) => !(x.ts === h.ts && x.text === h.text)))}>{t("削除")}</button>
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{h.text}</p>
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}
