import { useEffect, useState } from "react";
import { LucideGlyph } from "./AppIcon";
import { t } from "../lib/i18n";

/**
 * Clipboard history panel (Wave 3 shell feature, Alt+V — the
 * hotkey lives in components/ShellHotkeys).
 *
 * Reads the SAME store as the Clipboard History app
 * (apps/packs/system3.tsx ClipboardApp): useLocal<string[]>
 * under the key "webos.clipboardHistory", a JSON array of strings,
 * newest first (the app unshifts new entries and caps at 50). The
 * read goes through plain localStorage exactly like useLocal does,
 * so the per-user storage namespacing in lib/users applies
 * identically and both surfaces see the same history.
 *
 * Clicking an entry writes it back to the real clipboard with
 * navigator.clipboard.writeText and closes the panel. Esc closes.
 */

export const CLIPBOARD_HISTORY_KEY = "webos.clipboardHistory";
const PANEL_LIMIT = 20;

function readHistory(): string[] {
  try {
    const raw = localStorage.getItem(CLIPBOARD_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string").slice(0, PANEL_LIMIT);
  } catch {
    return [];
  }
}

export default function ClipboardPanel({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<string[]>(() => readHistory());
  const [failed, setFailed] = useState(false);

  // Re-read on open and whenever the underlying store changes in
  // another tab / surface while the panel is up.
  useEffect(() => {
    setEntries(readHistory());
    const onStorage = () => setEntries(readHistory());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onClose();
    } catch {
      // Clipboard write can be denied (permissions / focus rules):
      // keep the panel open and say so instead of closing silently.
      setFailed(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9900]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t("クリップボード履歴")}
    >
      <div className="shell-overlay-in absolute inset-x-0 bottom-12 mx-auto w-full max-w-2xl px-3">
        <div className="overflow-hidden rounded-2xl bg-slate-900/95 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
            <span aria-hidden><LucideGlyph name="clipboard-list" size={15} /></span>
            <span className="flex-1 text-sm font-semibold">{t("クリップボード履歴")}</span>
            <span className="text-[11px] text-slate-400">
              {t("クリックでコピーして貼り付けられます")}
            </span>
            <button
              className="relative rounded px-1.5 py-0.5 text-xs text-slate-300 transition after:absolute after:-inset-2 after:content-[''] hover:bg-white/10 active:bg-white/20"
              onClick={onClose}
              aria-label={t("閉じる")}
            >
              <LucideGlyph name="x" size={12} />
            </button>
          </div>
          {failed && (
            <p className="border-b border-white/10 bg-red-500/15 px-4 py-2 text-xs text-red-200">
              {t("コピーに失敗しました。ブラウザの権限を確認してください。")}
            </p>
          )}
          <div className="flex max-h-[40vh] gap-2 overflow-x-auto overflow-y-hidden px-3 py-3">
            {entries.length === 0 && (
              <p className="w-full py-6 text-center text-sm text-slate-400">
                {t("クリップボードの履歴はまだありません")}
              </p>
            )}
            {entries.map((text, i) => (
              <button
                key={`${i}:${text.slice(0, 24)}`}
                className="flex h-28 w-44 shrink-0 flex-col rounded-xl bg-white/8 p-3 text-left ring-1 ring-white/10 transition hover:bg-white/15 focus:bg-white/15 active:bg-white/20"
                style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
                onClick={() => void pick(text)}
                title={text}
              >
                <span className="mb-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {i === 0 ? t("最新") : `#${i + 1}`}
                </span>
                <span className="line-clamp-4 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-100">
                  {text}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
