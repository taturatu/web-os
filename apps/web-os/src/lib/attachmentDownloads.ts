/**
 * Shell-level handler for attachment navigations inside proxied pages.
 *
 * The service worker (public/sw.js, tag attach-nav1) intercepts a GET
 * navigation whose response is `Content-Disposition: attachment` —
 * the shape the Browser app's click hook cannot see in advance (no
 * <a download>, no file extension in the path; Google Lens's download
 * link is the canonical case). The SW answers 204 so the frame stays
 * on the current page and broadcasts { type:
 * "webos:attachment-download", url: <proxied URL> } to every window
 * client. This handler (registered once from App) turns that message
 * into a normal Web OS download: re-fetch through the proxy as a
 * Blob, then save via saveDownloadedBlob — the user's chosen folder
 * when its permission is already granted, plus the VFS
 * 「ダウンロード」 mirror either way — and reports the outcome in
 * the notification centre.
 *
 * Permission note: the click that started the navigation happened
 * inside the iframe, so this top-level handler usually has no fresh
 * user gesture to re-request folder permission with. When the
 * persisted handle's permission is not already "granted", the save
 * falls back to a plain anchor download (still VFS-mirrored) and the
 * notification says so; granting the folder once from the Browser's
 * download panel or the File Manager makes later attachment
 * downloads land in the folder directly.
 */
import {
  formatBytes,
  prepareDownloadDirPermission,
  saveProxiedDownload,
} from "./download";
import { postNotification } from "./notify";
import { unproxiedUrl } from "./proxy";
import { onProxyAttachment } from "./proxyBridge";

import { t } from "./i18n";
let installed = false;
/** URL → last handled time; the SW broadcast can reach us more than
 *  once for a single navigation (retries, multiple frames), and a
 *  download must not run twice. */
const recent = new Map<string, number>();
const DEDUPE_MS = 15_000;

async function runAttachmentDownload(realUrl: string, cookie?: string): Promise<void> {
  // Best effort: if the folder permission only needs a query (already
  // granted) this is a no-op; if it could be re-requested under an
  // activation window, take the chance — never blocks the download.
  try {
    await prepareDownloadDirPermission();
  } catch {
    /* ignore — saveDownloadedBlob reports the actual outcome */
  }
  try {
    // dl-stream1: stream into the folder when its permission is
    // already granted (no size limit); Blob + anchor otherwise.
    // dl-cookie1: the proxy host hands over the target site's cookies
    // (from the UV cookie jar this shell cannot read) so cookie-gated
    // downloads re-fetch the file, not an HTML error page.
    const outcome = await saveProxiedDownload(realUrl, {
      requestPermission: false,
      cookie,
    });
    const dl = { filename: outcome.filename, blob: { size: outcome.size } };
    // dl-fix1: when the save fell back to a plain anchor download, say
    // WHY and how to get folder saving back — the old text blamed
    // "no permission" for every reason, and there was no recovery
    // path short of reading the manual.
    let dest: string;
    let guidance = "";
    if (outcome.method === "folder") {
      dest = t("フォルダ「{outcome.dirName}」", { "outcome.dirName": outcome.dirName });
    } else if (outcome.reason === "no-permission") {
      dest = t("通常のダウンロード（フォルダ権限がないため）");
      guidance =
        t(" フォルダに直接保存するには、ブラウザのダウンロードパネルでフォルダの許可を有効にしてください。");
    } else if (outcome.reason === "no-dir") {
      dest = t("通常のダウンロード（保存先フォルダ未設定のため）");
      guidance =
        t(" 保存先フォルダが未設定です。ファイルマネージャで選ぶとフォルダに直接保存されます。");
    } else if (outcome.reason === "unsupported") {
      dest = t("通常のダウンロード（このブラウザはフォルダ保存に未対応のため）");
    } else {
      dest = t("通常のダウンロード（フォルダへの書き込みに失敗したため）");
      guidance =
        t(" ブラウザのダウンロードパネルでフォルダを選び直すと回復する場合があります。");
    }
    const vfsNote = outcome.vfs.imported
      ? t("＋仮想ファイル「ダウンロード」にも保存")
      : !outcome.vfs.imported && outcome.vfs.reason === "too-large"
        ? t("（サイズが大きいため仮想ファイルには保存していません）")
        : t("（仮想ファイルへの保存は失敗しました）");
    postNotification(
      t("ブラウザ"),
      t("ダウンロードを保存しました"),
      `${dl.filename}（${formatBytes(dl.blob.size)}）→ ${dest}${vfsNote}${guidance}`,
    );
  } catch (err) {
    postNotification(
      t("ブラウザ"),
      t("ダウンロードに失敗しました"),
      err instanceof Error ? err.message : String(err),
    );
  }
}

function handleAttachmentProxiedUrl(proxiedUrl: string, cookie?: string): void {
  const real = unproxiedUrl(proxiedUrl);
  if (!real) return;
  const now = Date.now();
  for (const [key, at] of recent) {
    if (now - at > DEDUPE_MS) recent.delete(key);
  }
  if (recent.has(real)) return;
  recent.set(real, now);
  void runAttachmentDownload(real, cookie);
}

/** Register the attachment listeners exactly once. */
export function initAttachmentDownloadHandler(): void {
  if (installed) return;
  installed = true;
  // Origin isolation (2026-11-27): the intercepting service worker
  // now lives on the proxy origin; its host page forwards the notice
  // across the bridge (validated origin + window + nonce upstream).
  onProxyAttachment(handleAttachmentProxiedUrl);
  // Legacy path: a shell-origin SW from an older build could still
  // post this during a transition — keep accepting it.
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data as { type?: unknown; url?: unknown } | null;
    if (!data || data.type !== "webos:attachment-download") return;
    if (typeof data.url !== "string") return;
    handleAttachmentProxiedUrl(data.url);
  });
}
