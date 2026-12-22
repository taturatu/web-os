import { useEffect, useState } from "react";
import {
  clearFileHash,
  hashHasFilePayload,
  importWosFile,
  payloadFromHash,
  type WosFilePayload,
} from "../lib/fileLink";
import { formatBytes } from "../lib/vfs";
import { postNotification } from "../lib/notify";
import { t } from "../lib/i18n";

/**
 * 渡すリンクの受け取り確認 (Wave 11): when the page is opened
 * with a `#wosfile=` hash, the payload is decoded locally (the
 * hash never reached a server) and the user is asked before
 * anything is stored. Accepting adds the file to the receiver's
 * own VFS under a fresh id; declining just clears the hash.
 * Either way the hash is removed so a reload never re-offers.
 */
export default function FileLinkPrompt() {
  const [payload, setPayload] = useState<WosFilePayload | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!hashHasFilePayload(window.location.hash)) return;
    const decoded = payloadFromHash(window.location.hash);
    if (decoded) setPayload(decoded);
    else setInvalid(true);
  }, []);

  const close = () => {
    clearFileHash();
    setPayload(null);
    setInvalid(false);
    setDone(null);
  };

  // Dialog basics (same pattern as ShareSheet, audit #5/#27): this
  // modal had role="dialog"/aria-modal but no keyboard way out —
  // Escape now closes it (never while an import is in flight).
  useEffect(() => {
    if (!payload && !invalid && !done) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, invalid, done, busy]);

  const accept = async () => {
    if (!payload || busy) return;
    setBusy(true);
    try {
      const file = await importWosFile(payload);
      postNotification("vfiles", t("ファイルを受け取りました"), file.name);
      setDone(file.name);
    } catch {
      setDone(null);
      setInvalid(true);
    } finally {
      setBusy(false);
    }
  };

  if (!payload && !invalid && !done) return null;

  return (
    <div
      className="fixed inset-0 z-[12500] flex items-center justify-center bg-slate-950/55 px-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("ファイルの受け取り")}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-800 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
        {done ? (
          <>
            <h2 className="text-base font-semibold">{t("受け取りました")}</h2>
            <p className="mt-2 text-sm leading-relaxed">
              {t("「{name}」を仮想ファイルに追加しました。", { name: done })}
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                className="min-h-10 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                onClick={close}
              >
                {t("閉じる")}
              </button>
            </div>
          </>
        ) : invalid ? (
          <>
            <h2 className="text-base font-semibold">{t("リンクを読み取れませんでした")}</h2>
            <p className="mt-2 text-sm leading-relaxed">
              {t("このリンクは形式が違うか、壊れているため取り込めませんでした。")}
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                className="min-h-10 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                onClick={close}
              >
                {t("閉じる")}
              </button>
            </div>
          </>
        ) : payload ? (
          <>
            <h2 className="text-base font-semibold">{t("ファイルを受け取りますか？")}</h2>
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex gap-2">
                <dt className="shrink-0 font-semibold">{t("名前")}</dt>
                <dd className="min-w-0 truncate">{payload.name}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="shrink-0 font-semibold">{t("大きさ")}</dt>
                <dd>{formatBytes(new Blob([payload.content]).size)}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="shrink-0 font-semibold">{t("保存先")}</dt>
                <dd>{t("仮想ファイル")} / {payload.folder || t("受け取り")}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("リンクの中身はこの端末の中でだけ読み取られ、サーバーには送られていません。")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="min-h-10 rounded-lg bg-black/[0.05] px-4 py-2 text-sm font-medium transition hover:bg-black/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:bg-white/10 dark:hover:bg-white/15"
                onClick={close}
              >
                {t("やめる")}
              </button>
              <button
                type="button"
                disabled={busy}
                className="min-h-10 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-50"
                onClick={() => void accept()}
              >
                {t("受け取る")}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
