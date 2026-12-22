import { useEffect, useRef, useState } from "react";
import { appById, appTitle } from "../apps/registry";
import AppIcon, { LucideGlyph } from "./AppIcon";
import {
  clearCustomIcon,
  closeIconPicker,
  processIconImage,
  setCustomIcon,
  useCustomIcons,
  useIconPickerAppId,
} from "../lib/customIcons";
import { vfsList, type VFile } from "../lib/vfs";
import { t } from "../lib/i18n";

/**
 * Custom-icon picker (2026-12-16): the single dialog behind every
 * 「アイコンを変更」 menu entry (desktop icon menu, Start pin menu,
 * home / phone sheets). Opened via lib/customIcons'
 * requestIconPicker(); mounted once in components/Desktop next to
 * the other shell hosts so it covers the phone shell too.
 *
 * Two sources: upload an image from the device, or pick an image
 * already sitting in the VFS (ファイル置き場). Either way the image
 * is centre-cropped + downscaled by processIconImage before it is
 * stored. 「既定のアイコンに戻す」 only appears while a custom
 * icon is actually set for the app.
 */
export default function CustomIconPickerHost() {
  const appId = useIconPickerAppId();
  const customIcons = useCustomIcons();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showFiles, setShowFiles] = useState(false);
  const [files, setFiles] = useState<VFile[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Fresh state every time the dialog opens for an app.
  useEffect(() => {
    if (appId) {
      setBusy(false);
      setError("");
      setShowFiles(false);
      setFiles(null);
    }
  }, [appId]);

  useEffect(() => {
    if (!appId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeIconPicker();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [appId]);

  if (!appId) return null;
  const app = appById(appId);
  if (!app) return null;
  const hasCustom = typeof customIcons[appId] === "string";

  const applyBlob = async (blob: Blob) => {
    setBusy(true);
    setError("");
    try {
      const dataUrl = await processIconImage(blob);
      if (!setCustomIcon(appId, dataUrl)) {
        setError(t("保存できませんでした（端末の保存容量が不足している可能性があります）"));
        return;
      }
      closeIconPicker();
    } catch {
      setError(t("画像を読み込めませんでした"));
    } finally {
      setBusy(false);
    }
  };

  const loadFiles = async () => {
    setShowFiles(true);
    if (files !== null) return;
    try {
      const all = await vfsList();
      setFiles(
        all.filter(
          (f) =>
            f.encoding === "base64" &&
            typeof f.mime === "string" &&
            f.mime.startsWith("image/") &&
            !f.locked,
        ),
      );
    } catch {
      setFiles([]);
    }
  };

  const btn =
    "flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 disabled:opacity-50";

  return (
    <div
      className="fixed inset-0 z-[10200] flex items-center justify-center bg-black/45 p-4"
      onClick={() => {
        if (!busy) closeIconPicker();
      }}
    >
      <div
        className="os-panel w-96 max-w-[94vw] rounded-2xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={t("アイコンを変更")}
      >
        <div className="flex items-center gap-3">
          <AppIcon appId={appId} size={52} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{appTitle(app)}</p>
            <p className="os-muted text-xs">{t("アイコンを変更")}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-1">
          <button
            type="button"
            className={btn}
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            <LucideGlyph name="image" size={16} />
            {t("端末から画像を選ぶ")}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void applyBlob(f);
            }}
          />
          <button
            type="button"
            className={btn}
            disabled={busy}
            onClick={() => void loadFiles()}
          >
            <LucideGlyph name="folder-open" size={16} />
            {t("ファイル置き場から選ぶ")}
          </button>
          {hasCustom && (
            <button
              type="button"
              className={`${btn} text-red-500`}
              disabled={busy}
              onClick={() => {
                clearCustomIcon(appId);
                closeIconPicker();
              }}
            >
              <LucideGlyph name="rotate-ccw" size={16} />
              {t("既定のアイコンに戻す")}
            </button>
          )}
        </div>

        {showFiles && (
          <div className="mt-3 max-h-52 overflow-y-auto rounded-xl bg-black/10 p-2 dark:bg-white/5">
            {files === null ? (
              <p className="os-muted px-2 py-3 text-center text-xs">{t("読み込み中…")}</p>
            ) : files.length === 0 ? (
              <p className="os-muted px-2 py-3 text-center text-xs">
                {t("ファイル置き場に画像がありません")}
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    disabled={busy}
                    className="group flex flex-col items-center gap-1 rounded-lg p-1.5 transition hover:bg-white/10 disabled:opacity-50"
                    title={f.name}
                    onClick={() => {
                      const url = `data:${f.mime};base64,${f.content}`;
                      void fetch(url)
                        .then((r) => r.blob())
                        .then((b) => applyBlob(b))
                        .catch(() => setError(t("画像を読み込めませんでした")));
                    }}
                  >
                    <img
                      src={`data:${f.mime};base64,${f.content}`}
                      alt=""
                      draggable={false}
                      className="h-12 w-12 rounded-[24%] object-cover ring-1 ring-black/15"
                      loading="lazy"
                    />
                    <span className="w-full truncate text-center text-[10px] leading-tight">
                      {f.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {busy && <p className="os-muted mt-3 text-xs">{t("処理中…")}</p>}
        {error && <p className="mt-3 text-xs text-red-500">{error}</p>}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="rounded-lg px-3 py-1.5 text-sm transition hover:bg-white/10 disabled:opacity-50"
            disabled={busy}
            onClick={closeIconPicker}
          >
            {t("キャンセル")}
          </button>
        </div>
      </div>
    </div>
  );
}
