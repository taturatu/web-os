import { useEffect, useRef, useState } from "react";
import {
  SHELL_THEMES,
  WALLPAPERS,
  shellThemeOf,
  updateSettings,
  useOsSettings,
  wallpaperOf,
  type ShellTheme,
} from "../lib/settings";
import {
  SEARCH_ENGINES,
  loadSearchEngine,
  type SearchEngineId,
} from "../apps/BrowserApp";
import AccountSection from "./AccountSection";
import { LucideGlyph, NamedIcon } from "./AppIcon";
import ThemePreview from "./ThemePreview";
import {
  getActiveUser,
  markUnlocked,
  renameUser,
  setUserPassword,
  useUsers,
  userHasPassword,
  verifyUserPassword,
} from "../lib/users";
import { vaultChangePassphrase, vaultEnabled } from "../lib/dataVault";
import {
  fsAccessSupported,
  loadDownloadDirHandle,
  pickAndSaveDownloadDir,
} from "../lib/fsHandles";
import { isOobeReRun, markOobeDone, markOobeStarted } from "../lib/oobe";
import { takeDeepLinkQuick } from "../lib/deepLink";
import { postNotification } from "../lib/notify";
import "../lib/i18n/wave8";
import { signalShellReady } from "../lib/boot";
import { trackOobeComplete, trackOobeSkip, trackOobeStep } from "../lib/activityAnalytics";

import { t, setLang, useLang, LANGS, LANG_LABELS, type Lang } from "../lib/i18n";
/**
 * First-run setup wizard (OOBE). Web OS itself plays host: the OS
 * greets the visitor ("はじめまして、Web OS だよ！") and walks them
 * through the essentials in its own voice, while every control writes
 * straight into the real OS machinery — renameUser for the profile,
 * updateSettings for wallpaper / accent, setUserPassword (PBKDF2) for
 * the lock password, and the shared File System Access handle for the
 * download folder. Nothing here is a mock: what you pick is already
 * live behind the wizard (the desktop wallpaper IS the wizard's
 * backdrop).
 *
 * Shown once on a genuine first run (lib/oobe decides), and again
 * whenever the Settings app asks for a re-run (mode="rerun"), where
 * already-configured items present as 設定済み instead of blank forms.
 *
 * Selection rule (2026-12-03, user request): in "first" mode —
 * which covers both a genuine first run and the one-time
 * current-version re-run for existing users — every choice starts
 * UNSELECTED (no default is pre-picked, the name field starts
 * empty) and a step's 次へ stays disabled until every required
 * choice on that step has actually been made by the user. The
 * account step is the only skippable one. Steps whose content is
 * optional by design (password, download folder) carry no required
 * choice. The Settings re-run (mode="rerun") keeps the older,
 * pre-filled behaviour. Nothing here clears stored data: choices
 * apply live exactly as before, so abandoning the wizard mid-way
 * leaves the existing environment intact.
 *
 * Steps added 2026-12-03 (same user request — only choices backed
 * by real settings): 表示と時計 (night light / clock format /
 * seconds, all OsSettings) and ブラウザ (the browser's default
 * search engine, the same webos.searchEngine store BrowserApp
 * uses). The wallpaper picker also accepts an uploaded photo,
 * processed exactly like the Wallpaper Studio app (downscale to
 * 1280px wide, JPEG 0.85) into settings.wallpaperImage.
 */

const USER_ICONS = ["smile", "bird", "paw-print", "rocket", "cherry", "trophy", "gamepad-2", "sparkles", "leaf", "star"];
// Same palette as the Settings app's accent picker. Each swatch
// carries a visible name label (HAR item 5, 2026-12-17): a bare
// colour dot gave no text cue for what was picked or missing.
const ACCENTS: { hex: string; name: string }[] = [
  { hex: "#0284c7", name: "青" },
  { hex: "#7c3aed", name: "紫" },
  { hex: "#db2777", name: "ピンク" },
  { hex: "#059669", name: "緑" },
  { hex: "#d97706", name: "オレンジ" },
  { hex: "#dc2626", name: "赤" },
  { hex: "#475569", name: "グレー" },
];

const STEPS = ["言語", "ようこそ", "プロフィール", "見た目", "表示と時計", "ブラウザ", "アカウント", "パスワード", "保存先", "完了"] as const;

const IN =
  "w-full rounded-xl bg-white/10 px-4 py-3 text-base text-white outline-none ring-1 ring-white/25 placeholder:text-slate-400 focus:bg-white/15 focus:ring-2 focus:ring-white/70";

/** The four-pane window mark — Web OS's "face". */
function FaceMark({ size = 44, animated = false }: { size?: number; animated?: boolean }) {
  const panes = [
    "bg-gradient-to-br from-sky-300 to-sky-500",
    "bg-gradient-to-br from-cyan-300 to-cyan-500",
    "bg-gradient-to-br from-indigo-400 to-indigo-600",
    "bg-gradient-to-br from-violet-400 to-fuchsia-600",
  ];
  const cell = Math.floor(size / 2) - 2;
  return (
    <div
      aria-hidden
      className={`grid shrink-0 grid-cols-2 gap-1 ${animated ? "oobe-bob" : ""}`}
      style={{ width: size, height: size }}
    >
      {panes.map((cls, i) => (
        <div
          key={i}
          className={`rounded-[4px] shadow ${cls} ${animated ? "boot-pane" : ""}`}
          style={{ width: cell, height: cell, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  );
}

/** Speech bubble: the OS talking, with the step's controls below it. */
function Speech({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-2xl bg-white/10 p-2 ring-1 ring-white/20 backdrop-blur">
        <FaceMark size={36} animated />
      </div>
      <div className="relative min-w-0 flex-1 rounded-2xl rounded-tl-md bg-white/10 px-4 py-3 ring-1 ring-white/20 backdrop-blur">
        <span
          aria-hidden
          className="absolute -left-[5px] top-4 h-3 w-3 rotate-45 bg-white/10 ring-1 ring-white/20"
          style={{ clipPath: "polygon(0 0, 0 100%, 100% 100%)" }}
        />
        <h2 className="text-lg font-semibold leading-snug">{title}</h2>
        {children && <div className="mt-1 text-sm leading-relaxed text-slate-300">{children}</div>}
      </div>
    </div>
  );
}

/** Two-choice picker for the binary settings (night light, clock
 *  format, seconds). `value === null` renders both choices
 *  unselected — the strict first-run state. */
function BoolPick({
  value,
  onPick,
  trueLabel,
  falseLabel,
}: {
  value: boolean | null;
  onPick: (v: boolean) => void;
  trueLabel: string;
  falseLabel: string;
}) {
  const btn = (v: boolean, label: string) => (
    <button
      key={String(v)}
      type="button"
      aria-pressed={value === v}
      onClick={() => onPick(v)}
      className={`flex-1 rounded-xl px-4 py-3 text-base font-medium ring-2 transition ${
        value === v
          ? "bg-white/25 text-white ring-white"
          : "bg-white/10 text-slate-100 ring-white/15 hover:bg-white/20"
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex gap-2.5">
      {btn(true, trueLabel)}
      {btn(false, falseLabel)}
    </div>
  );
}

export default function SetupWizard({
  mode,
  onComplete,
}: {
  mode: "first" | "rerun";
  onComplete: () => void;
}) {
  const settings = useOsSettings();
  const lang = useLang();
  const wallpaper = wallpaperOf(settings);
  const accent = settings.accent;
  const active = getActiveUser();
  /** Strict selection rule (see the file header): "first" mode —
   *  genuine first runs AND the one-time version re-run — starts
   *  every choice unselected and gates 次へ on real picks. The
   *  Settings re-run keeps the pre-filled behaviour. */
  const strict = mode === "first";
  // Reactive view of the registry: renameUser replaces the user
  // record, so previews/summary read the stored values from here
  // (the local input state below is only the text field's content).
  const { active: activeUser } = useUsers();

  const [step, setStep] = useState(0);
  /** True once the user picks a wallpaper by hand in this wizard —
   *  while false, picking a design also applies the wallpaper
   *  preset that matches the design's mood (see SHELL_THEMES).
   *  For an existing user (Settings re-run, or the one-time
   *  current-version re-run — lib/oobe isOobeReRun) it starts true:
   *  their wallpaper is an existing setting, so picking a design
   *  must not silently replace it (or drop a custom wallpaper
   *  image); the pairing offer is a first-run nicety only. */
  const [wpTouched, setWpTouched] = useState(
    () => mode === "rerun" || isOobeReRun(),
  );
  const [dir, setDir] = useState<"next" | "prev">("next");

  // 2026-12-20 (user request): the wizard no longer offers a
  // Chromebook-mode / normal-mode choice. Setup always proceeds
  // in the normal profile; an existing Chromebook-mode profile is
  // untouched (the mode flag is never written here), and the
  // Settings app keeps its own mode switch for later.

  // Profile (applied live via renameUser). In strict mode the name
  // field starts EMPTY and no icon is pre-picked — the stored
  // profile keeps its values until the user actually types/picks
  // (renameUser never overwrites with an empty value).
  const [name, setName] = useState(() => (strict ? "" : active.name));
  const [icon, setIcon] = useState<string | null>(() =>
    strict ? null : active.icon,
  );

  // Language step pick (strict mode): the live language still
  // applies the moment a button is tapped (setLang), this only
  // records that the user made the choice themselves.
  const [pickedLang, setPickedLang] = useState<Lang | null>(null);

  // Appearance picks (strict mode): which design / wallpaper /
  // accent the user tapped in THIS wizard run. The settings
  // themselves apply live as before; these drive the selected
  // ring and the step gate. pickedWp is a WALLPAPERS id, or
  // "custom" after a photo upload.
  const [pickedTheme, setPickedTheme] = useState<ShellTheme | null>(null);
  const [pickedWp, setPickedWp] = useState<string | null>(null);
  const [pickedAccent, setPickedAccent] = useState<string | null>(null);
  const [wpError, setWpError] = useState("");
  const wpFileRef = useRef<HTMLInputElement>(null);

  // Display & clock picks (strict mode): night light / 24h /
  // seconds. In rerun mode the live settings values are shown.
  const [pickedNight, setPickedNight] = useState<boolean | null>(null);
  const [picked24h, setPicked24h] = useState<boolean | null>(null);
  const [pickedSec, setPickedSec] = useState<boolean | null>(null);

  // Default search engine pick (ブラウザ step). Written to the
  // same localStorage key BrowserApp uses (webos.searchEngine).
  const [pickedEngine, setPickedEngine] = useState<SearchEngineId | null>(
    () => (strict ? null : loadSearchEngine()),
  );

  // Password.
  const [hasPw, setHasPw] = useState(() => userHasPassword(active.id));
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwSetNow, setPwSetNow] = useState(false);
  const [showPwChange, setShowPwChange] = useState(false);

  // Download folder.
  const [folderName, setFolderName] = useState<string | null>(null);
  const [folderError, setFolderError] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);

  // Boot sequence (lib/boot): the setup wizard is the gate screen
  // on a first run — it being on screen is what "desktop ready"
  // means for the boot steps in that flow.
  useEffect(() => {
    signalShellReady();
  }, []);

  // First run: record that setup has started, so a reload mid-way
  // returns here instead of slipping through to the desktop
  // (lib/oobe needsOobe reads the marker). The completion flag is
  // only written by finish().
  useEffect(() => {
    if (mode === "first") markOobeStarted();
  }, [mode]);

  // Activity analytics (2026-12-29): OOBE step reached + current phase.
  useEffect(() => {
    trackOobeStep(step);
  }, [step]);

  useEffect(() => {
    let alive = true;
    void loadDownloadDirHandle().then((h) => {
      if (alive) setFolderName(h?.name ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);

  const go = (next: number) => {
    setDir(next > step ? "next" : "prev");
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
  };

  const applyName = (value: string, ic: string) => {
    setName(value);
    setIcon(ic);
    renameUser(active.id, value, ic);
  };

  /** Name typing: applies live with the icon picked so far (an
   *  empty icon argument leaves the stored icon untouched). */
  const onNameChange = (value: string) => {
    setName(value);
    renameUser(active.id, value, icon ?? "");
  };

  /** Default search engine: the exact write BrowserApp performs. */
  const pickEngine = (id: SearchEngineId) => {
    setPickedEngine(id);
    try {
      localStorage.setItem("webos.searchEngine", id);
    } catch {
      /* storage unavailable: the pick still counts for this run */
    }
  };

  /** Wallpaper photo upload — the Wallpaper Studio app's own
   *  processing (downscale to 1280px wide, JPEG 0.85) into the
   *  same settings.wallpaperImage store, so the photo persists
   *  across restarts and rides the existing sync / CB seeding. */
  const onWpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setWpError("");
    try {
      const bmp = await createImageBitmap(f);
      try {
        const scale = Math.min(1, 1280 / bmp.width);
        const w = Math.max(1, Math.round(bmp.width * scale));
        const h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("canvas unavailable");
        ctx.drawImage(bmp, 0, 0, w, h);
        updateSettings({ wallpaperImage: canvas.toDataURL("image/jpeg", 0.85) });
        setWpTouched(true);
        setPickedWp("custom");
      } finally {
        bmp.close();
      }
    } catch {
      setWpError(t("写真を読み込めなかった…もう一度試してみてね"));
    }
  };

  /** Strict-mode gate: has the user made every required choice on
   *  step i? Steps not listed carry no required choice (welcome,
   *  account — skippable, password / folder — optional by design).
   *  Always true outside strict mode. */
  const stepDone = (i: number): boolean => {
    if (!strict) return true;
    switch (i) {
      case 0:
        return pickedLang !== null;
      case 2:
        return name.trim() !== "" && icon !== null;
      case 3:
        return pickedTheme !== null && pickedWp !== null && pickedAccent !== null;
      case 4:
        return pickedNight !== null && picked24h !== null && pickedSec !== null;
      case 5:
        return pickedEngine !== null;
      default:
        return true;
    }
  };
  const allDone = STEPS.every((_, i) => stepDone(i));

  /** Nudge (HAR item 5, 2026-12-17): 次へ is no longer `disabled`
   *  when a step is incomplete — a disabled button cannot be
   *  clicked, so the user got no explanation at all. The button
   *  now uses aria-disabled and a click on an incomplete step
   *  records the nudge: the missing choices are listed by name
   *  under the button. -1 = no nudge, 99 = the finish button. */
  const [nudgeStep, setNudgeStep] = useState(-1);
  const missingLabels = (i: number): string[] => {
    if (!strict) return [];
    switch (i) {
      case 0:
        return pickedLang === null ? [t("言語")] : [];
      case 2:
        return [
          ...(name.trim() === "" ? [t("名前")] : []),
          ...(icon === null ? [t("アイコン")] : []),
        ];
      case 3:
        return [
          ...(pickedTheme === null ? [t("デザイン")] : []),
          ...(pickedWp === null ? [t("壁紙")] : []),
          ...(pickedAccent === null ? [t("テーマ色")] : []),
        ];
      case 4:
        return [
          ...(pickedNight === null ? [t("夜間モード")] : []),
          ...(picked24h === null ? [t("時刻の表示形式")] : []),
          ...(pickedSec === null ? [t("秒の表示")] : []),
        ];
      case 5:
        return pickedEngine === null ? [t("検索エンジン")] : [];
      default:
        return [];
    }
  };

  const applyPassword = async () => {
    setPwError("");
    if (hasPw && !(await verifyUserPassword(active.id, pwCurrent))) {
      setPwError(t("現在のパスワードが違うみたい…もう一度確認してね"));
      return;
    }
    if (pw.length < 4) {
      setPwError(t("パスワードは4文字以上にしてね"));
      return;
    }
    if (pw !== pw2) {
      setPwError(t("確認用のパスワードと一致していないよ"));
      return;
    }
    setPwBusy(true);
    try {
      // Data Vault sync (review #7): if encryption is already on for
      // this user, re-wrap the DEK with the new password in the same
      // operation; a failed re-wrap aborts the change.
      if (vaultEnabled(active.id)) {
        const ok = await vaultChangePassphrase(pwCurrent, pw, active.id);
        if (!ok) {
          setPwError(t("データ暗号化のパスフレーズと一致しません。暗号化設定からパスフレーズを変更してください"));
          return;
        }
      }
      await setUserPassword(active.id, pw);
      setHasPw(true);
      setPwSetNow(true);
      setPw("");
      setPw2("");
      setPwCurrent("");
      setShowPwChange(false);
    } finally {
      setPwBusy(false);
    }
  };

  const pickFolder = async () => {
    setFolderError("");
    setFolderBusy(true);
    try {
      const dirHandle = await pickAndSaveDownloadDir();
      setFolderName(dirHandle.name);
    } catch (e) {
      // Closing the picker is a normal choice, not an error.
      if ((e as DOMException)?.name !== "AbortError") {
        setFolderError(t("フォルダを選べなかった…もう一度試してみてね"));
      }
    } finally {
      setFolderBusy(false);
    }
  };

  /** Quick start (Wave 8): finish the wizard right now with the
   *  defaults already in place — detected language, default
   *  theme / wallpaper, no Chromebook mode change, and NO
   *  password. The password step is optional by design in this
   *  wizard (see the step-8 copy), so skipping it defers nothing
   *  security-mandatory; the button copy and the notification
   *  posted here both say plainly that no password is set, and
   *  the lock gate afterwards still applies as usual (an existing
   *  user WITH a password who re-runs the wizard lands on the
   *  lock screen, never straight on the desktop). */
  const quickFinish = () => {
    markOobeDone();
    trackOobeComplete(mode === "first" ? "quick" : "quick_rerun");
    // Only claim "no password" when that is actually true (an
    // existing user re-running the wizard may already have one).
    if (!hasPw) {
      postNotification(
        "setup",
        t("すぐ試す（クイックスタート）"),
        t("クイックスタートで開始しました。パスワードは未設定です。「設定」アプリからいつでも追加できます。"),
      );
    }
    onComplete();
  };
  const quickAutoRef = useRef(false);
  useEffect(() => {
    if (mode !== "first" || quickAutoRef.current) return;
    quickAutoRef.current = true;
    // ?quick=1 (lib/deepLink): the link asked for quick start, so
    // run it as soon as the wizard mounts.
    if (takeDeepLinkQuick()) quickFinish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const finish = () => {
    // 2026-12-20: no mode choice in the wizard (see the state note
    // above) — finish never touches the Chromebook-mode flag, so a
    // first run lands in the normal profile and an existing
    // Chromebook-mode profile is left exactly as it was.
    markOobeDone();
    trackOobeComplete(mode === "first" ? "complete" : "complete_rerun");
    // A password typed minutes ago in this wizard is proof enough of
    // knowledge — don't bounce the brand-new user into the lock
    // screen they just came from setting up.
    if (pwSetNow) markUnlocked();
    onComplete();
  };

  const primaryBtn =
    "rounded-xl px-6 py-3 text-base font-semibold text-white shadow-lg transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
  const ghostBtn =
    "rounded-xl bg-white/10 px-5 py-3 text-base font-medium text-slate-100 ring-1 ring-white/15 transition hover:bg-white/20 active:scale-[0.98]";
  const card = "rounded-3xl bg-slate-950/55 p-5 ring-1 ring-white/15 backdrop-blur-md sm:p-6";

  // Quick start card (2026-12-16, external review #7; pinned
  // 2026-12-16 round 3 #4; bottom-bar layout 2026-12-17 round
  // 4): the Wave 8 entry was a ghost button under a divider —
  // easy to miss, and nothing said how it differed from the
  // full flow, so the 11 steps felt mandatory and long. It
  // became a full-width accent card on the first two steps,
  // visually on par with the primary path, with copy that
  // states the trade-off up front: every step skipped,
  // defaults, no password — all changeable later in Settings.
  // In-flow at the END of steps 0/1 it landed below the fold
  // at ordinary window sizes, so round 3 pinned it as a fixed
  // overlay with matching bottom padding on the content. The
  // overlay still failed the reviewer: at shorter CSS
  // viewports (150% zoom, DPR-2-class displays) the padding
  // did not clear the card, and the language choices and the
  // 次へ / はじめる buttons sat UNDER it, unclickable
  // (measured on production, round 4). The card is therefore
  // no longer an overlay at all: it is a real flex row at the
  // bottom of the wizard root (rendered below), taking actual
  // layout height while the step content scrolls in the space
  // above it. Overlap is impossible by construction, at any
  // viewport height, zoom or DPR. First mode only; the
  // Settings re-run keeps its single deliberate flow.
  const quickStartPinned =
    mode === "first" && step <= 1 ? (
      <div className="flex shrink-0 justify-center px-4 pb-4 pt-1">
        <div className="w-full max-w-md rounded-3xl bg-gradient-to-br from-sky-500/35 to-fuchsia-500/25 p-4 text-left shadow-2xl ring-2 ring-sky-300/70 backdrop-blur-md">
          <div className="flex items-center gap-2 text-base font-bold">
            <LucideGlyph name="zap" size={19} />
            {t("すぐ試す（クイックスタート）")}
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-100">
            {t("設定のステップは全部飛ばします。")}
            {t("パスワードなし・既定の設定のまますぐデスクトップへ進みます。言語やテーマ、パスワードはあとから「設定」でいつでも変更・追加できます。")}
          </p>
          <button
            type="button"
            className="mt-3 w-full rounded-xl bg-white px-6 py-3 text-base font-bold text-slate-900 shadow-lg transition hover:bg-slate-100 active:scale-[0.98]"
            onClick={quickFinish}
          >
            {t("すぐ試す（クイックスタート）")}
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div className="fixed inset-0 z-[19500] flex flex-col text-slate-100 select-none">
      {/* Live wallpaper backdrop — picking a wallpaper in step 3
          re-skins the whole wizard, exactly like the desktop. */}
      <div className={`fixed inset-0 -z-10 ${wallpaper.className}`} aria-hidden />
      {settings.wallpaperImage && (
        <div
          aria-hidden
          className="fixed inset-0 -z-10 bg-cover bg-center"
          style={{ backgroundImage: `url(${settings.wallpaperImage})` }}
        />
      )}
      <div aria-hidden className={`pointer-events-none fixed -left-32 -top-32 -z-10 h-96 w-96 rounded-full blur-3xl ${wallpaper.glowA}`} />
      <div aria-hidden className={`pointer-events-none fixed -bottom-40 right-10 -z-10 h-[28rem] w-[28rem] rounded-full blur-3xl ${wallpaper.glowB}`} />
      <div aria-hidden className="fixed inset-0 -z-10 bg-slate-950/35" />

      {/* Scroll region: everything except the quick-start bar
          below. The bar is a sibling flex row, so step content
          can never slide underneath it (round 4). */}
      <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 py-5 sm:py-8">
        {/* Header: identity + progress */}
        <header className="mb-6">
          <div className="mb-3 flex items-center gap-2.5">
            <FaceMark size={26} />
            <span className="text-sm font-semibold tracking-wide">{t("Web OS セットアップ")}</span>
            <span className="ml-auto text-xs text-slate-300">
              {t("ステップ")}{step + 1} / {STEPS.length}：{t(STEPS[step])}
            </span>
          </div>
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <div
                key={s}
                className="h-1.5 flex-1 rounded-full transition-all duration-500"
                style={{
                  backgroundColor: i <= step ? accent : "rgba(255,255,255,0.18)",
                }}
              />
            ))}
          </div>
        </header>

        {/* Step body (keyed for the transition animation) */}
        <main
          key={step}
          className={`flex-1 ${dir === "next" ? "oobe-step-next" : "oobe-step-prev"}`}
        >
          {step === 0 && (
            <div className="flex flex-col items-center pt-4 text-center sm:pt-10">
              <div className="relative mb-6">
                <span className="boot-glow absolute inset-0 -z-10 scale-150 rounded-full bg-sky-500/40 blur-2xl" aria-hidden />
                <FaceMark size={92} animated />
              </div>
              <h1 className="text-2xl font-bold leading-snug sm:text-3xl">
                言語 / Language / 语言 / اللغة / Lingua / Язык
              </h1>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
                {t("まず、使う言語を選んでね。選んだ瞬間から、ぜんぶその言語で表示されるよ。あとから「設定」でも変えられるよ。")}
              </p>
              <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                {LANGS.map((l: Lang) => {
                  const selected = strict ? pickedLang === l : lang === l;
                  return (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={selected}
                      className={`rounded-2xl px-5 py-4 text-lg font-semibold ring-1 backdrop-blur transition ${
                        selected
                          ? "bg-white/25 text-white ring-2 ring-white"
                          : "bg-white/10 text-slate-100 ring-white/15 hover:bg-white/20"
                      }`}
                      onClick={() => {
                        setPickedLang(l);
                        setLang(l);
                      }}
                    >
                      {LANG_LABELS[l]}
                    </button>
                  );
                })}
              </div>
              <button
                className={`${primaryBtn} mt-10 w-full sm:w-auto sm:px-12 ${!stepDone(0) ? "opacity-60" : ""}`}
                style={{ backgroundColor: accent }}
                aria-disabled={!stepDone(0)}
                onClick={() => (stepDone(0) ? go(1) : setNudgeStep(0))}
              >
                {t("次へ")}
              </button>
              {strict && !stepDone(0) && (
                <p role="status" className="mt-3 text-sm text-amber-200">
                  {nudgeStep === 0
                    ? t("まだ選んでいない項目があるよ：{items}", { items: missingLabels(0).join("、") })
                    : t("全部選ぶと進めるよ")}
                </p>
              )}
              {/* Quick start lives in the pinned card at the
                  wizard root (see quickStartPinned) so it is
                  always on screen on this step. */}
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col items-center pt-4 text-center sm:pt-10">
              <div className="relative mb-6">
                <span className="boot-glow absolute inset-0 -z-10 scale-150 rounded-full bg-sky-500/40 blur-2xl" aria-hidden />
                <FaceMark size={92} animated />
              </div>
              <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
                {t("はじめまして、")}<br className="sm:hidden" />
                {t("Web OS だよ！")}</h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-slate-200">
                {t("ぼくはブラウザの中で動く OS。アプリもゲームも、ネットも Linux も、ぜんぶこの中で動くんだ。 これから最初の設定をいっしょにやろう。3分くらいで終わるよ。")}</p>
              <div className="mt-8 grid w-full grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
                {[
                  { e: "monitor", t: t("本物っぽいデスクトップ"), d: t("ウィンドウもタスクバーも") },
                  { e: "globe", t: t("ブラウザ内蔵"), d: t("サイトも動画もそのまま") },
                  { e: "gamepad-2", t: t("アプリ＆ゲーム"), d: t("200を超えるアプリ入り") },
                  { e: "lock-keyhole", t: t("しっかり守る"), d: t("パスワードでロック可能") },
                ].map((f) => (
                  <div key={f.t} className="rounded-2xl bg-white/10 px-3.5 py-3 ring-1 ring-white/15 backdrop-blur">
                    <div className="text-2xl"><NamedIcon name={f.e} size={24} /></div>
                    <div className="mt-1.5 text-sm font-semibold leading-tight">{f.t}</div>
                    <div className="mt-0.5 text-xs leading-snug text-slate-300">{f.d}</div>
                  </div>
                ))}
              </div>
              <button
                className={`${primaryBtn} mt-10 w-full sm:w-auto sm:px-12`}
                style={{ backgroundColor: accent }}
                onClick={() => go(2)}
              >
                {t("はじめる")}</button>
              {/* Quick start lives in the pinned card at the
                  wizard root (see quickStartPinned) so it is
                  always on screen on this step too. The
                  deliberate full setup (はじめる above) stays
                  available. */}
              {/* First run has no CASUAL skip path (2026-12-02,
                  user request): the wizard is walked to the end,
                  and only the account step may be skipped in-step.
                  The one deliberate exception is the Wave 8 quick
                  start above (2026-12-13): an explicit, labelled
                  "try it now" entry that finishes with defaults
                  and no password — not a silent skip. */}
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("まず、きみのことを教えて！")}>
                {t("ぼくが呼ぶ名前と、アイコンを選んでね。入力すると、その場で OS に反映されるよ。")}</Speech>
              <div className={card}>
                <div className="mb-5 flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/10 text-3xl ring-2 ring-white/25">
                    {activeUser.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xl font-semibold">{activeUser.name}</div>
                    <div className="text-sm text-slate-400">{t("ロック画面やスタートメニューに表示されるよ")}</div>
                  </div>
                </div>
                <label className="mb-1.5 block text-sm font-medium text-slate-300">{t("名前")}</label>
                <input
                  className={IN}
                  value={name}
                  onChange={(e) => onNameChange(e.target.value)}
                  placeholder={t("例：たつ")}
                  maxLength={24}
                  autoFocus
                />
                <label className="mb-1.5 mt-5 block text-sm font-medium text-slate-300">{t("アイコン")}</label>
                <div className="flex flex-wrap gap-2">
                  {USER_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      aria-label={t("アイコン {ic}", { "ic": ic })}
                      aria-pressed={icon === ic}
                      className={`flex h-12 w-12 items-center justify-center rounded-xl text-2xl transition ${
                        icon === ic ? "bg-white/25 ring-2 ring-white" : "bg-white/10 ring-1 ring-white/15 hover:bg-white/20"
                      }`}
                      onClick={() => applyName(name, ic)}
                    >
                      <NamedIcon name={ic} size={24} />
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-xs text-slate-400">{t("あとから「設定」アプリでもいつでも変えられるよ。")}</p>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("見た目を決めよう")}>
                {t("壁紙とテーマ色を選んでみて。後ろの景色がその場で変わるよ — デスクトップもこの見た目になるんだ。")}</Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">{t("デザイン（レイアウト）")}</label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {SHELL_THEMES.map((th) => {
                    const selected = strict
                      ? pickedTheme === th.id
                      : shellThemeOf(settings) === th.id;
                    return (
                    <button
                      key={th.id}
                      type="button"
                      aria-pressed={selected}
                      className={`overflow-hidden rounded-xl text-left ring-2 transition ${
                        selected
                          ? "ring-white"
                          : "ring-white/15 hover:ring-white/50"
                      }`}
                      onClick={() => {
                        setPickedTheme(th.id);
                        updateSettings({
                          shellTheme: th.id,
                          ...(wpTouched ? {} : { wallpaperId: th.wallpaperId }),
                        });
                      }}
                    >
                      <ThemePreview theme={th.id} accent={accent} heightClass="h-16" />
                      <span className="block bg-black/45 px-2 py-1.5">
                        <span className="block text-xs font-semibold">{th.name}</span>
                        <span className="block text-[10px] leading-snug text-slate-300">{t(th.description)}</span>
                      </span>
                    </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-400">{t("デザインに合う壁紙も一緒に選ばれるよ（壁紙を自分で選んだあとはそちらが優先）。あとから「設定」でもいつでも変えられるよ。")}</p>
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("壁紙")}</label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {WALLPAPERS.map((w) => {
                    const selected = strict
                      ? pickedWp === w.id
                      : settings.wallpaperId === w.id && !settings.wallpaperImage;
                    return (
                    <button
                      key={w.id}
                      type="button"
                      aria-pressed={selected}
                      className={`overflow-hidden rounded-xl text-left ring-2 transition ${
                        selected
                          ? "ring-white"
                          : "ring-white/15 hover:ring-white/50"
                      }`}
                      onClick={() => {
                        setWpTouched(true);
                        setPickedWp(w.id);
                        updateSettings({ wallpaperId: w.id });
                      }}
                    >
                      <span className={`relative block h-14 ${w.className}`}>
                        <span className={`absolute left-2 top-2 h-5 w-5 rounded-full blur-md ${w.glowA}`} />
                      </span>
                      <span className="block bg-black/45 px-2 py-1.5 text-xs">{t(w.name)}</span>
                    </button>
                    );
                  })}
                  {settings.wallpaperImage && (
                    <button
                      type="button"
                      aria-pressed={strict ? pickedWp === "custom" : true}
                      className={`overflow-hidden rounded-xl text-left ring-2 transition ${
                        strict
                          ? pickedWp === "custom"
                            ? "ring-white"
                            : "ring-white/15 hover:ring-white/50"
                          : "ring-white"
                      }`}
                      onClick={() => {
                        setWpTouched(true);
                        setPickedWp("custom");
                      }}
                    >
                      <span
                        className="block h-14 bg-cover bg-center"
                        style={{ backgroundImage: `url(${settings.wallpaperImage})` }}
                      />
                      <span className="block bg-black/45 px-2 py-1.5 text-xs">{t("自分の写真")}</span>
                    </button>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className={ghostBtn}
                    onClick={() => wpFileRef.current?.click()}
                  >
                    {settings.wallpaperImage ? t("写真を変更する") : t("写真をアップロード")}
                  </button>
                  <input
                    ref={wpFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void onWpUpload(e)}
                  />
                  <span className="text-xs text-slate-400">{t("自分の写真を背景にできるよ")}</span>
                </div>
                {wpError && (
                  <p role="alert" className="mt-2 rounded-lg bg-red-900/60 px-3 py-2 text-sm text-red-100">{wpError}</p>
                )}
                {settings.wallpaperImage && (
                  <p role="status" className="mt-2 text-xs text-amber-200">
                    {t("いまは自分で作った壁紙画像が設定されているよ。プリセットを選ぶとそちらに切り替わるよ。")}</p>
                )}
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("テーマ色（アクセント）")}</label>
                <div className="flex flex-wrap gap-2.5">
                  {ACCENTS.map(({ hex: c, name }) => {
                    const selected = strict ? pickedAccent === c : accent === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={selected}
                        aria-label={t("テーマ色 {name}", { name })}
                        className="flex w-14 flex-col items-center gap-1.5 rounded-xl px-1 py-1.5 transition hover:bg-white/10"
                        onClick={() => {
                          setPickedAccent(c);
                          updateSettings({ accent: c });
                        }}
                      >
                        <span
                          aria-hidden
                          className={`h-10 w-10 rounded-full ring-2 ring-offset-2 ring-offset-slate-900 transition ${
                            selected ? "ring-white" : "ring-transparent"
                          }`}
                          style={{ backgroundColor: c }}
                        />
                        <span className={`text-[11px] leading-none ${selected ? "font-semibold text-white" : "text-slate-300"}`}>
                          {t(name)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {/* Preview: a faithful miniature of the chosen
                    design's desktop (bar/dock placement, window
                    buttons and corners follow the theme). */}
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("プレビュー")}</label>
                <div className="relative overflow-hidden rounded-xl ring-1 ring-white/20">
                  <ThemePreview theme={shellThemeOf(settings)} accent={accent} heightClass="h-40" wallpaperId={settings.wallpaperId} />
                </div>
                <p className="mt-2 text-xs text-slate-400">{t("こんな感じのデスクトップになるよ")}</p>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("画面と時計の好みを教えて")}>
                {t("夜間ライトや時計の表示は、毎日目にするもの。最初に好みに合わせておこう。")}</Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">{t("夜間ライト（画面全体を暖色にする）")}</label>
                <BoolPick
                  value={strict ? pickedNight : settings.nightLight}
                  onPick={(v) => {
                    setPickedNight(v);
                    updateSettings({ nightLight: v });
                  }}
                  trueLabel={t("使う")}
                  falseLabel={t("使わない")}
                />
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("時計の形式")}</label>
                <BoolPick
                  value={strict ? picked24h : settings.clock24h}
                  onPick={(v) => {
                    setPicked24h(v);
                    updateSettings({ clock24h: v });
                  }}
                  trueLabel={t("24時間")}
                  falseLabel={t("12時間")}
                />
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("秒を表示")}</label>
                <BoolPick
                  value={strict ? pickedSec : settings.showSeconds}
                  onPick={(v) => {
                    setPickedSec(v);
                    updateSettings({ showSeconds: v });
                  }}
                  trueLabel={t("表示する")}
                  falseLabel={t("表示しない")}
                />
                <p className="mt-4 text-xs text-slate-400">{t("あとから「設定」アプリでもいつでも変えられるよ。")}</p>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("検索に使うサービスを選んでね")}>
                {t("ブラウザで言葉を調べるときに使う検索エンジンだよ。あとからブラウザの設定でも変えられるよ。")}</Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">{t("既定の検索エンジン")}</label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SEARCH_ENGINES.map((e) => {
                    const selected = pickedEngine === e.id;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        aria-pressed={selected}
                        className={`rounded-2xl px-5 py-4 text-lg font-semibold ring-1 backdrop-blur transition ${
                          selected
                            ? "bg-white/25 text-white ring-2 ring-white"
                            : "bg-white/10 text-slate-100 ring-white/15 hover:bg-white/20"
                        }`}
                        onClick={() => pickEngine(e.id)}
                      >
                        {e.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  {t("Google はプロキシ経由だと bot チェックが出ることがあるよ。迷ったら DuckDuckGo がおすすめ。")}</p>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("アカウントを作る？")}>
                {t("アカウントを作ると、名前や設定を他の端末と共有できるよ。このステップだけはスキップできるから、要らないと思ったらそのまま進んでね。あとから「設定」アプリでも作れるよ。")}</Speech>
              <div className={card}>
                {/* The existing Settings account section, reused
                    as-is (same create / sign-in logic, lib/cloudSync)
                    — no second implementation. */}
                <AccountSection />
                <button
                  type="button"
                  className="mt-1 text-sm text-slate-300 underline-offset-4 hover:text-white hover:underline"
                  onClick={() => {
                    trackOobeSkip(6);
                    go(7);
                  }}
                >
                  {t("アカウントを作らずに進む（スキップ）")}</button>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("合言葉を決める？")}>
                {t("ロック用のパスワードを設定すると、起動したときに合言葉を聞くようになるよ。 ハッシュ化して保存するから、ぼくにも中身は分からない仕組みだよ。")}</Speech>
              <div className={card}>
                {hasPw && !showPwChange ? (
                  <div className="flex flex-col items-start gap-3">
                    <div className="flex items-center gap-2.5 text-base">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/25 ring-1 ring-emerald-300/50"><LucideGlyph name="check" size={17} /></span>
                      <span className="font-semibold">{t("パスワードは設定済みだよ")}</span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-300">
                      {pwSetNow
                        ? t("さっき設定した合言葉でロックできるよ。そのまま次へ進んで大丈夫。")
                        : t("いまの合言葉でロックできるよ。変えたくなったら下のボタンからどうぞ。")}
                    </p>
                    {!pwSetNow && (
                      <button className={ghostBtn} onClick={() => setShowPwChange(true)}>
                        {t("パスワードを変更する")}</button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {hasPw && (
                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-300">{t("現在のパスワード")}</label>
                        <input
                          className={IN}
                          type="password"
                          value={pwCurrent}
                          onChange={(e) => setPwCurrent(e.target.value)}
                          placeholder={t("現在のパスワード")}
                          autoComplete="current-password"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-300">
                        {hasPw ? t("新しいパスワード") : t("パスワード")}{t("（4文字以上）")}</label>
                      <input
                        className={IN}
                        type="password"
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        placeholder={t("パスワード")}
                        autoComplete="new-password"
                        autoFocus={!hasPw}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-300">{t("パスワード（確認）")}</label>
                      <input
                        className={IN}
                        type="password"
                        value={pw2}
                        onChange={(e) => setPw2(e.target.value)}
                        placeholder={t("もう一度入力")}
                        autoComplete="new-password"
                      />
                    </div>
                    {pwError && (
                      <p role="alert" className="rounded-lg bg-red-900/60 px-3 py-2 text-sm text-red-100">{pwError}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        className={primaryBtn}
                        style={{ backgroundColor: accent }}
                        disabled={pwBusy}
                        onClick={() => void applyPassword()}
                      >
                        {pwBusy ? t("設定中…") : hasPw ? t("パスワードを変更") : t("パスワードを設定")}
                      </button>
                      {hasPw && (
                        <button className={ghostBtn} onClick={() => setShowPwChange(false)}>
                          {t("やめる")}</button>
                      )}
                    </div>
                    {!hasPw && (
                      <p className="text-xs leading-relaxed text-slate-400">
                        {t("今は決めなくても大丈夫。「次へ」で進めばスキップになるし、あとから「設定」アプリでも作れるよ。 忘れると初期化が必要になるから、覚えられる合言葉にしてね。")}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="flex flex-col gap-4">
              <Speech title={t("ダウンロードの置き場所を決めよう")}>
                {t("ブラウザでダウンロードしたファイルは、選んだフォルダと Web OS の中のファイル置き場の両方に保存されるよ。")}</Speech>
              <div className={card}>
                {!fsAccessSupported ? (
                  <div className="flex flex-col gap-2 text-sm leading-relaxed text-slate-200">
                    <p>
                      {t("このブラウザはフォルダを選ぶ機能（File System Access API）に対応していないみたい。 ダウンロードはブラウザ標準の保存先と、Web OS 内のファイル置き場に保存されるよ。")}</p>
                    <p className="text-slate-400">
                      {t("Chrome や Edge で開くと、ここで自分のフォルダを選べるようになるよ。あとからでも設定できるから、このまま進んで大丈夫。")}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
                      <span className="text-3xl"><LucideGlyph name="folder-open" size={29} /></span>
                      <div className="min-w-0">
                        <div className="text-xs text-slate-400">{t("いまの保存先フォルダ")}</div>
                        <div className="truncate text-base font-semibold">
                          {folderName ?? t("まだ選んでいないよ")}
                        </div>
                      </div>
                    </div>
                    {folderError && (
                      <p role="alert" className="rounded-lg bg-red-900/60 px-3 py-2 text-sm text-red-100">{folderError}</p>
                    )}
                    <div>
                      <button
                        className={primaryBtn}
                        style={{ backgroundColor: accent }}
                        disabled={folderBusy}
                        onClick={() => void pickFolder()}
                      >
                        {folderBusy ? t("選択中…") : folderName ? t("フォルダを選び直す") : t("フォルダを選ぶ")}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400">
                      {t("選んだフォルダへの保存許可はブラウザが管理するよ。あとからファイルマネージャーやブラウザの設定でも変更できるよ。")}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 9 && (
            <div className="flex flex-col items-center gap-4 pt-2 sm:pt-6">
              <div className="oobe-pop">
                <FaceMark size={72} animated />
              </div>
              <Speech title={t("じゅんび完了！")}>
                {t("これで準備はばっちり。デスクトップで待ってるね — 楽しんでいって！")}</Speech>
              <div className={`${card} w-full`}>
                <dl className="flex flex-col divide-y divide-white/10 text-sm">
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("ユーザー")}</dt>
                    <dd className="flex min-w-0 items-center gap-2 font-medium">
                      <span className="text-xl">{activeUser.icon}</span>
                      <span className="truncate">{activeUser.name}</span>
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("壁紙")}</dt>
                    <dd className="flex min-w-0 items-center gap-2 font-medium">
                      <span className={`h-5 w-9 shrink-0 rounded ${wallpaper.className} ring-1 ring-white/25`} />
                      <span className="truncate">{settings.wallpaperImage ? t("カスタム画像") : t(wallpaper.name)}</span>
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("テーマ色")}</dt>
                    <dd className="flex items-center gap-2 font-medium">
                      <span className="h-5 w-5 rounded-full ring-1 ring-white/40" style={{ backgroundColor: accent }} />
                      {accent}
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("デザイン")}</dt>
                    <dd className="font-medium">
                      {SHELL_THEMES.find((th) => th.id === shellThemeOf(settings))?.name ?? "Windows 10"}
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("検索")}</dt>
                    <dd className="font-medium">
                      {SEARCH_ENGINES.find((e) => e.id === (pickedEngine ?? loadSearchEngine()))?.label ?? "DuckDuckGo"}
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("パスワード")}</dt>
                    <dd className="font-medium">
                      {hasPw ? t("設定済み（ロックできるよ）") : t("なし（あとから設定できるよ）")}
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">{t("保存先")}</dt>
                    <dd className="min-w-0 truncate font-medium">
                      {folderName ? t("フォルダ「{folderName}」＋ Web OS 内", { "folderName": folderName }) : t("ブラウザ標準の保存先 ＋ Web OS 内")}
                    </dd>
                  </div>
                </dl>
              </div>
              <button
                className={`${primaryBtn} mt-2 w-full py-4 text-lg sm:w-auto sm:px-14 ${strict && !allDone ? "opacity-60" : ""}`}
                style={{ backgroundColor: accent }}
                aria-disabled={strict && !allDone}
                onClick={() => (strict && !allDone ? setNudgeStep(99) : finish())}
              >
                {t("使い始める")}</button>
              {strict && !allDone && (
                <p role="status" className="text-sm text-amber-200">
                  {nudgeStep === 99
                    ? t("まだ選んでいない項目があるよ：{items}", {
                        items: STEPS.flatMap((_, i) => missingLabels(i)).join("、"),
                      })
                    : t("まだ選んでいない項目があるよ")}
                </p>
              )}
            </div>
          )}
        </main>

        {/* Footer navigation (welcome and finish carry their own CTAs) */}
        {step > 1 && step < STEPS.length - 1 && (
          <footer className="mt-6 flex items-center gap-3">
            <button className={ghostBtn} onClick={() => go(step - 1)}>
              {t("もどる")}</button>
            <div className="flex-1" />
            {/* Per-step skip exists only on the account step
                (rendered in-step) in first mode — every other step
                must be walked through with 次へ (2026-12-02). The
                rerun wizard keeps the old step-skip link. */}
            {mode === "rerun" && (
              <button
                className="px-2 py-3 text-base text-slate-300 underline-offset-4 transition hover:text-white hover:underline"
                onClick={() => {
                  trackOobeSkip(step);
                  go(step + 1);
                }}
              >
                {t("スキップ")}</button>
            )}
            {strict && !stepDone(step) && (
              <span role="status" className="max-w-56 text-right text-sm text-amber-200">
                {nudgeStep === step
                  ? t("まだ選んでいない項目があるよ：{items}", { items: missingLabels(step).join("、") })
                  : t("全部選ぶと進めるよ")}
              </span>
            )}
            <button
              className={`${primaryBtn} ${!stepDone(step) ? "opacity-60" : ""}`}
              style={{ backgroundColor: accent }}
              aria-disabled={!stepDone(step)}
              onClick={() => (stepDone(step) ? go(step + 1) : setNudgeStep(step))}
            >
              {t("次へ")}</button>
          </footer>
        )}
        {step === STEPS.length - 1 && (
          <footer className="mt-6">
            <button className={ghostBtn} onClick={() => go(step - 1)}>
              {t("もどる")}</button>
          </footer>
        )}
      </div>
      </div>
      {/* Quick-start bar (steps 0–1, first run only): a real
          flex row at the wizard's bottom edge, always on
          screen and never covering the step content — see
          quickStartPinned above. */}
      {quickStartPinned}
    </div>
  );
}
