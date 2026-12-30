import { useCallback, useEffect, useRef, useState } from "react";
import { shellThemeOf, useOsSettings } from "../lib/settings";
import { unlockAchievement } from "../lib/achievements";
import { t } from "../lib/i18n";
import "../lib/i18n/wave8theme";

/**
 * Easter egg (Wave 8): a FAKE crash screen — Windows-style BSOD or
 * macOS-style kernel panic, picked from the active shell theme
 * (Apple themes get the panic, everything else gets the BSOD).
 *
 * Triggers (all deliberate, all harmless):
 *  - Spotlight: type "bsod", "kernel panic", 「ブルースクリーン」
 *    or 「カーネルパニック」 and run the joke entry;
 *  - the Konami code (↑↑↓↓←→←→ B A) typed anywhere in the shell;
 *  - clicking the build line in the About app five times.
 *
 * The screen is pure theatre: no state is touched, and any click
 * or key press dismisses it instantly. A hint line says so, so it
 * can never be mistaken for a real failure for long.
 */

export type FakeCrashMode = "bsod" | "panic";

export const FAKE_CRASH_EVENT = "webos-fake-crash";

/** Ask the mounted FakeCrash overlay to appear. Mode defaults to
 *  whichever suits the active shell theme. */
export function showFakeCrash(mode?: FakeCrashMode): void {
  window.dispatchEvent(
    new CustomEvent<FakeCrashMode | undefined>(FAKE_CRASH_EVENT, { detail: mode }),
  );
}

const KONAMI = [
  "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown",
  "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight",
  "b", "a",
];

export default function FakeCrash() {
  const settings = useOsSettings();
  const [mode, setMode] = useState<FakeCrashMode | null>(null);
  const openedAtRef = useRef(0);

  const open = useCallback(
    (m?: FakeCrashMode) => {
      const theme = shellThemeOf(settings);
      const picked =
        m ?? (theme === "macos" || theme === "ios" || theme === "iphone" ? "panic" : "bsod");
      openedAtRef.current = Date.now();
      setMode(picked);
      unlockAchievement("crash-tourist");
    },
    [settings],
  );

  useEffect(() => {
    const onShow = (e: Event) => {
      open((e as CustomEvent<FakeCrashMode | undefined>).detail);
    };
    window.addEventListener(FAKE_CRASH_EVENT, onShow);
    return () => window.removeEventListener(FAKE_CRASH_EVENT, onShow);
  }, [open ]);

  // Konami code listener (shell-wide; letter keys typed into a
  // text field don't count, arrows always do).
  useEffect(() => {
    let pos = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      // Some Android keyboards / IMEs dispatch keydown with `key`
      // undefined or empty (auto error 2026-12-30: TypeError reading
      // 'length' at the minified `d.key.length` in this listener —
      // index bundle line 79 col 345885). A missing key is simply "not
      // a Konami key", never a crash.
      if (typeof e.key !== "string" || e.key.length === 0) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (typing && (key === "b" || key === "a")) {
        pos = 0;
        return;
      }
      pos = key === KONAMI[pos] ? pos + 1 : key === KONAMI[0] ? 1 : 0;
      if (pos >= KONAMI.length) {
        pos = 0;
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);

  // Dismiss on any input — with a short grace period so the very
  // interaction that opened the screen can't close it again.
  useEffect(() => {
    if (!mode) return;
    const dismiss = () => {
      if (Date.now() - openedAtRef.current < 400) return;
      setMode(null);
    };
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("keydown", dismiss, true);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("keydown", dismiss, true);
    };
  }, [mode]);

  if (!mode) return null;
  return mode === "bsod" ? <Bsod /> : <KernelPanic />;
}

function Bsod() {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    const iv = window.setInterval(() => {
      setPct((p) => {
        const next = p + Math.floor(Math.random() * 9) + 3;
        return next >= 100 ? 100 : next;
      });
    }, 420);
    return () => window.clearInterval(iv);
  }, []);
  // Deterministic pseudo-QR (decorative blocks, not a real code).
  const cells = Array.from({ length: 121 }, (_, i) => ((i * 2654435761) >>> 8) % 3 !== 0);
  return (
    <div className="fixed inset-0 z-[10020] flex cursor-pointer flex-col bg-[#0067c0] px-[10vw] py-[9vh] text-white" role="presentation">
      <div className="text-[16vh] font-thin leading-none">:(</div>
      <p className="mt-[5vh] max-w-3xl text-[2.6vh] leading-relaxed">
        {t("お使いの Web OS で問題が発生したため、再起動する必要があります。エラー情報を収集しています。その後、自動的に再起動します。")}
      </p>
      <p className="mt-[3vh] text-[2.6vh]">{pct}% {t("完了")}</p>
      <div className="mt-auto flex items-end gap-6">
        <div className="grid shrink-0 grid-cols-11 gap-[2px] bg-white p-2" aria-hidden="true">
          {cells.map((on, i) => (
            <span key={i} className={`h-[6px] w-[6px] ${on ? "bg-slate-900" : "bg-white"}`} />
          ))}
        </div>
        <div className="text-[1.7vh] leading-relaxed opacity-90">
          <p>{t("この問題と可能な解決方法の詳細については、後でオンラインで検索してください。")}</p>
          <p className="mt-2">
            {t("停止コード:")} WEBOS_JOKE_NOT_AN_ERROR
          </p>
          <p className="mt-3 font-semibold text-yellow-200">
            {t("※ これはイースターエッグのフェイク画面です。本物のエラーではありません。クリック／キー入力ですぐに戻ります。")}
          </p>
        </div>
      </div>
    </div>
  );
}

function KernelPanic() {
  const lines = [
    "You need to restart your computer. Hold down the Power",
    "button for several seconds or press the Restart button.",
    "",
    "Veuillez redémarrer votre ordinateur. Maintenez la touche",
    "de démarrage enfoncée pendant plusieurs secondes.",
    "",
    "コンピュータを再起動する必要があります。パワーボタンを",
    "数秒間押し続けるか、リスタートボタンを押してください。",
    "",
    "您需要重新启动计算机。请按住电源按钮几秒钟，",
    "或按重新启动按钮。",
  ];
  return (
    <div className="fixed inset-0 z-[10020] flex cursor-pointer items-center justify-center bg-black px-6" role="presentation">
      <div className="max-w-xl text-center">
        <div className="mx-auto mb-8 flex h-20 w-20 items-center justify-center rounded-full border-4 border-slate-500 text-4xl text-slate-300" aria-hidden="true">
          ⏻
        </div>
        {lines.map((line, i) => (
          <p key={i} className="min-h-[1.4em] font-mono text-[15px] leading-relaxed text-slate-200">
            {line}
          </p>
        ))}
        <p className="mt-8 text-sm font-semibold text-yellow-200/90">
          {t("※ これはイースターエッグのフェイク画面です。本物のエラーではありません。クリック／キー入力ですぐに戻ります。")}
        </p>
      </div>
    </div>
  );
}
