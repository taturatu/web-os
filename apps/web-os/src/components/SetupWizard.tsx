import { useEffect, useRef, useState } from "react";
import {
  SHELL_THEMES,
  WALLPAPERS,
  shellThemeOf,
  updateSettings,
  useOsSettings,
  wallpaperOf,
} from "../lib/settings";
import {
  SEARCH_ENGINES,
  loadSearchEngine,
  type SearchEngineId,
} from "../apps/BrowserApp";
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
 * 2026-12-30 — slim first-run flow (funnel data: 言語2 → ようこそ1 →
 * プロフィール1 → 見た目1 → 表示と時計1 → ブラウザ0, quick start 2,
 * full completion 1). The default path is now three light screens:
 *
 *   0 言語    — welcome + language (a tap advances to the next step)
 *   1 なまえ  — name + icon (optional: defaults stay if left blank)
 *   2 できあがり — summary + 「すぐ使い始める」(primary, finishes the
 *                 wizard with the current settings — the old Wave 8
 *                 "quick start", now the main path) and a secondary
 *                 「こだわって設定する」 entry into the optional detail
 *                 screens below.
 *
 * Optional detail path (only entered on request, every screen shows
 * the current value and 次へ advances freely — no mandatory picks):
 *
 *   3 見た目       — design / wallpaper / accent (+ photo upload)
 *   4 表示と時計   — night light / 24h clock / seconds
 *   5 ブラウザ     — default search engine
 *   6 パスワード   — optional lock password
 *   7 保存先       — optional download folder
 *   8 完了         — summary + 「使い始める」
 *
 * Removed from the wizard (all still in Settings / Browser settings):
 * the standalone ようこそ screen (merged into the language screen and
 * the finish screen) and the アカウント step (AccountSection is in the
 * Settings app; a visitor is never asked for an account to start).
 *
 * Selection rule: in "first" mode a genuine first run still starts
 * every language button UNSELECTED — the language is the one required
 * pick (a person who cannot read the current language needs to choose
 * theirs), and tapping a language both applies it and advances. The
 * name, icon and every detail screen are optional now: their 次へ is
 * always available and the stored/default values stay unless the user
 * changes them. The Settings re-run (mode="rerun") and the one-time
 * re-run for an existing user (lib/oobe isOobeReRun) show their
 * current settings as-is and start at できあがり so nothing is
 * flashed at a returning visitor. Nothing here clears stored data.
 *
 * Analytics (lib/activityAnalytics → relay + GA4): trackOobeStep(n)
 * still fires on every step change with the numeric index above, so
 * the funnel 0→1→2 reads as the default path and 3+ as the detail
 * path; trackOobeComplete kind "quick" = finished via すぐ使い始める
 * (default path), "complete" = walked the detail path and finished,
 * with the _rerun variants for the Settings re-run.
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

const STEPS = ["言語", "なまえ", "できあがり", "見た目", "表示と時計", "ブラウザ", "パスワード", "保存先", "完了"] as const;
const STEP_LANG = 0;
const STEP_NAME = 1;
const STEP_FINISH = 2;
const STEP_DETAIL_START = 3;
const STEP_LOOK = 3;
const STEP_DISPLAY = 4;
const STEP_BROWSER = 5;
const STEP_PASSWORD = 6;
const STEP_FOLDER = 7;
const STEP_DONE = 8;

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
  /** Existing user's one-time re-run (old wizard version record): show
   *  their settings as they are and start at できあがり. */
  const rerunExisting = mode === "first" && isOobeReRun();
  /** Strict = genuine first run: the language buttons start unselected
   *  and a tap is required to advance. Everything else is optional. */
  const strict = mode === "first" && !rerunExisting;
  // Reactive view of the registry: renameUser replaces the user
  // record, so previews/summary read the stored values from here
  // (the local input state below is only the text field's content).
  const { active: activeUser } = useUsers();

  const [step, setStep] = useState(() => (rerunExisting ? STEP_FINISH : 0));
  /** True once the user picks a wallpaper by hand in this wizard —
   *  while false, picking a design also applies the wallpaper
   *  preset that matches the design's mood (see SHELL_THEMES).
   *  For an existing user (Settings re-run, or the one-time
   *  current-version re-run — lib/oobe isOobeReRun) it starts true:
   *  their wallpaper is an existing setting, so picking a design
   *  must not silently replace it (or drop a custom wallpaper
   *  image); the pairing offer is a first-run nicety only. */
  const [wpTouched, setWpTouched] = useState(
    () => mode === "rerun" || rerunExisting,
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

  const [wpError, setWpError] = useState("");
  const wpFileRef = useRef<HTMLInputElement>(null);

  // Default search engine (ブラウザ detail step). Written to the
  // same localStorage key BrowserApp uses (webos.searchEngine).
  const [engine, setEngine] = useState<SearchEngineId>(() => loadSearchEngine());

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
  // only written by finish() / quickFinish().
  useEffect(() => {
    if (mode === "first") markOobeStarted();
  }, [mode]);

  // Activity analytics (2026-12-29, step map updated 2026-12-30):
  // OOBE step reached + current phase. Step numbers stay the numeric
  // index in STEPS (0 言語 / 1 なまえ / 2 できあがり / 3 見た目 / …).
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
    setEngine(id);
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
      } finally {
        bmp.close();
      }
    } catch {
      setWpError(t("写真を読み込めなかった…もう一度試してみてね"));
    }
  };

  /** Gate: the language is the only required pick (genuine first run).
   *  Name, icon and every detail screen are optional. */
  const stepDone = (i: number): boolean => {
    if (!strict) return true;
    if (i === STEP_LANG) return pickedLang !== null;
    return true;
  };

  /** Nudge (HAR item 5, 2026-12-17): the button never uses `disabled`
   *  — a disabled button cannot be clicked, so the user got no
   *  explanation at all. aria-disabled + a click records the nudge. */
  const [nudgeStep, setNudgeStep] = useState(-1);
  const missingLabels = (i: number): string[] => {
    if (!strict) return [];
    if (i === STEP_LANG) return pickedLang === null ? [t("言語")] : [];
    return [];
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

  /** すぐ使い始める (the default finish, formerly Wave 8's quick
   *  start): finish the wizard right now with whatever settings are
   *  live — the detected/chosen language, default theme / wallpaper,
   *  no Chromebook mode change, and NO password. The password step
   *  is optional by design, so skipping it defers nothing that is
   *  security-mandatory; the button copy and the notification posted
   *  here both say plainly that no password is set, and the lock
   *  gate afterwards still applies as usual (an existing user WITH a
   *  password who re-runs the wizard lands on the lock screen, never
   *  straight on the desktop). */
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
  const linkBtn =
    "px-2 py-3 text-sm text-slate-300 underline-offset-4 transition hover:text-white hover:underline";
  const card = "rounded-3xl bg-slate-950/55 p-5 ring-1 ring-white/15 backdrop-blur-md sm:p-6";

  // Progress header: the default path counts 3 steps (言語 / なまえ /
  // できあがり); the optional detail screens count 6 of their own so
  // the short path never looks like "3 of 9".
  const inShort = step < STEP_DETAIL_START;
  const barTotal = inShort ? STEP_DETAIL_START : STEPS.length - STEP_DETAIL_START;
  const barPos = inShort ? step + 1 : step - STEP_DETAIL_START + 1;

  // Summary card, shared by できあがり (step 2) and 完了 (step 8).
  const summary = (
    <dl className="flex flex-col divide-y divide-white/10 text-sm">
      <div className="flex items-center gap-3 py-2.5">
        <dt className="w-24 shrink-0 text-slate-400">{t("ユーザー")}</dt>
        <dd className="flex min-w-0 items-center gap-2 font-medium">
          <span className="text-xl"><NamedIcon name={activeUser.icon} size={20} /></span>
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
          {SEARCH_ENGINES.find((e) => e.id === engine)?.label ?? "DuckDuckGo"}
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
  );

  return (
    <div className="fixed inset-0 z-[19500] flex flex-col text-slate-100 select-none">
      {/* Live wallpaper backdrop — picking a wallpaper in the 見た目
          detail step re-skins the whole wizard, exactly like the desktop. */}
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

      <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 py-5 sm:py-8">
        {/* Header: identity + progress */}
        <header className="mb-6">
          <div className="mb-3 flex items-center gap-2.5">
            <FaceMark size={26} />
            <span className="text-sm font-semibold tracking-wide">{t("Web OS セットアップ")}</span>
            <span className="ml-auto text-xs text-slate-300">
              {inShort
                ? `${t("ステップ")}${barPos} / ${barTotal}：${t(STEPS[step])}`
                : `${t("こだわり設定")} ${barPos} / ${barTotal}：${t(STEPS[step])}`}
            </span>
          </div>
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: barTotal }).map((_, i) => (
              <div
                key={i}
                className="h-1.5 flex-1 rounded-full transition-all duration-500"
                style={{
                  backgroundColor: i < barPos ? accent : "rgba(255,255,255,0.18)",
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
          {step === STEP_LANG && (
            <div className="flex flex-col items-center pt-2 text-center sm:pt-8">
              <div className="relative mb-5">
                <span className="boot-glow absolute inset-0 -z-10 scale-150 rounded-full bg-sky-500/40 blur-2xl" aria-hidden />
                <FaceMark size={76} animated />
              </div>
              <h1 className="text-xl font-bold leading-snug sm:text-2xl">
                言語 / Language / 语言 / اللغة / Lingua / Язык
              </h1>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-200">
                {t("はじめまして、")}{" "}{t("Web OS だよ！")}
              </p>
              <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-300">
                {t("まず、使う言語を選んでね。選んだ瞬間から、ぜんぶその言語で表示されるよ。あとから「設定」でも変えられるよ。")}
              </p>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400">
                {t("アプリもゲームも、ブラウザも Linux も、ぜんぶこの中で動くんだ。設定はほんの少しだけ — すぐにデスクトップへ行けるよ。")}
              </p>
              <div className="mt-7 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                        if (strict) {
                          // A tap both applies the language and moves on
                          // (one tap instead of pick + 次へ).
                          setPickedLang(l);
                          setLang(l);
                          go(STEP_NAME);
                        } else {
                          setLang(l);
                        }
                      }}
                    >
                      {LANG_LABELS[l]}
                    </button>
                  );
                })}
              </div>
              {strict ? (
                <p role="status" className="mt-6 text-sm text-amber-200/90">
                  {t("言語を選ぶと、すぐ次のステップへ進むよ")}
                </p>
              ) : (
                <button
                  className={`${primaryBtn} mt-10 w-full sm:w-auto sm:px-12`}
                  style={{ backgroundColor: accent }}
                  onClick={() => go(STEP_NAME)}
                >
                  {t("次へ")}
                </button>
              )}
            </div>
          )}

          {step === STEP_NAME && (
            <div className="flex flex-col gap-4">
              <Speech title={t("まず、きみのことを教えて！")}>
                {t("ぼくが呼ぶ名前と、アイコンを選んでね。入力すると、その場で OS に反映されるよ。")}
              </Speech>
              <div className={card}>
                <div className="mb-5 flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/10 text-3xl ring-2 ring-white/25">
                    <NamedIcon name={activeUser.icon} size={30} />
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
                <p className="mt-4 text-xs text-slate-400">
                  {t("空欄のまま「次へ」でも大丈夫。あとから「設定」で変えられるよ。")}
                </p>
              </div>
            </div>
          )}

          {step === STEP_FINISH && (
            <div className="flex flex-col items-center gap-4 pt-2 sm:pt-6">
              <div className="oobe-pop">
                <FaceMark size={72} animated />
              </div>
              <Speech title={t("じゅんび完了！")}>
                {t("これで準備はばっちり。デスクトップで待ってるね — 楽しんでいって！")}
              </Speech>
              <div className={`${card} w-full`}>
                {summary}
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  {t("表示と時計・検索エンジン・アカウント・保存先は、あとから「設定」やブラウザの設定から変えられるよ。")}
                </p>
              </div>
              <button
                className={`${primaryBtn} mt-2 w-full py-4 text-lg sm:w-auto sm:px-14`}
                style={{ backgroundColor: accent }}
                onClick={quickFinish}
              >
                {t("すぐ使い始める（おすすめ）")}
              </button>
              <button className={ghostBtn} onClick={() => go(STEP_LOOK)}>
                {t("見た目やパスワードもこだわって設定する")}
              </button>
            </div>
          )}

          {step === STEP_LOOK && (
            <div className="flex flex-col gap-4">
              <Speech title={t("見た目を決めよう")}>
                {t("壁紙とテーマ色を選んでみて。後ろの景色がその場で変わるよ — デスクトップもこの見た目になるんだ。")}</Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">{t("デザイン（レイアウト）")}</label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {SHELL_THEMES.map((th) => {
                    const selected = shellThemeOf(settings) === th.id;
                    return (
                    <button
                      key={th.id}
                      type="button"
                      aria-pressed={selected}
                      className={`overflow-hidden rounded-xl text-left ring-2 transition ${
                        selected ? "ring-white" : "ring-white/15 hover:ring-white/50"
                      }`}
                      onClick={() => {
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
                    const selected = settings.wallpaperId === w.id && !settings.wallpaperImage;
                    return (
                    <button
                      key={w.id}
                      type="button"
                      aria-pressed={selected}
                      className={`overflow-hidden rounded-xl text-left ring-2 transition ${
                        selected ? "ring-white" : "ring-white/15 hover:ring-white/50"
                      }`}
                      onClick={() => {
                        setWpTouched(true);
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
                      aria-pressed={true}
                      className="overflow-hidden rounded-xl text-left ring-2 ring-white transition"
                      onClick={() => setWpTouched(true)}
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
                    const selected = accent === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={selected}
                        aria-label={t("テーマ色 {name}", { name })}
                        className="flex w-14 flex-col items-center gap-1.5 rounded-xl px-1 py-1.5 transition hover:bg-white/10"
                        onClick={() => updateSettings({ accent: c })}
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

          {step === STEP_DISPLAY && (
            <div className="flex flex-col gap-4">
              <Speech title={t("画面と時計の好みを教えて")}>
                {t("夜間ライトや時計の表示は、毎日目にするもの。最初に好みに合わせておこう。")}</Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">{t("夜間ライト（画面全体を暖色にする）")}</label>
                <BoolPick
                  value={settings.nightLight}
                  onPick={(v) => updateSettings({ nightLight: v })}
                  trueLabel={t("使う")}
                  falseLabel={t("使わない")}
                />
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("時計の形式")}</label>
                <BoolPick
                  value={settings.clock24h}
                  onPick={(v) => updateSettings({ clock24h: v })}
                  trueLabel={t("24時間")}
                  falseLabel={t("12時間")}
                />
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">{t("秒を表示")}</label>
                <BoolPick
                  value={settings.showSeconds}
                  onPick={(v) => updateSettings({ showSeconds: v })}
                  trueLabel={t("表示する")}
                  falseLabel={t("表示しない")}
                />
                <p className="mt-4 text-xs text-slate-400">{t("あとから「設定」アプリでもいつでも変えられるよ。")}</p>
              </div>
            </div>
          )}

          {step === STEP_BROWSER && (
            <div className="flex flex-col gap-4">
              <Speech title={t("検索に使うサービスを選んでね")}>
                {t("ブラウザで言葉を調べるときに使う検索エンジンだよ。あとからブラウザの設定でも変えられるよ。")}</Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">{t("既定の検索エンジン")}</label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SEARCH_ENGINES.map((e) => {
                    const selected = engine === e.id;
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

          {step === STEP_PASSWORD && (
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
                        {t("決めなくても大丈夫。「次へ」で進めばスキップになるし、あとから「設定」アプリでも作れるよ。 忘れると初期化が必要になるから、覚えられる合言葉にしてね。")}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === STEP_FOLDER && (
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

          {step === STEP_DONE && (
            <div className="flex flex-col items-center gap-4 pt-2 sm:pt-6">
              <div className="oobe-pop">
                <FaceMark size={72} animated />
              </div>
              <Speech title={t("じゅんび完了！")}>
                {t("これで準備はばっちり。デスクトップで待ってるね — 楽しんでいって！")}</Speech>
              <div className={`${card} w-full`}>
                {summary}
              </div>
              <button
                className={`${primaryBtn} mt-2 w-full py-4 text-lg sm:w-auto sm:px-14`}
                style={{ backgroundColor: accent }}
                onClick={finish}
              >
                {t("使い始める")}</button>
            </div>
          )}
        </main>

        {/* Footer navigation (language and できあがり carry their own CTAs) */}
        {step >= STEP_NAME && step !== STEP_FINISH && step !== STEP_DONE && (
          <footer className="mt-6 flex items-center gap-3">
            <button className={ghostBtn} onClick={() => go(step - 1)}>
              {t("もどる")}</button>
            <div className="flex-1" />
            {/* Settings re-run keeps its old step-skip link. */}
            {mode === "rerun" && (
              <button
                className={linkBtn}
                onClick={() => {
                  trackOobeSkip(step);
                  go(step + 1);
                }}
              >
                {t("スキップ")}</button>
            )}
            {/* Detail path (first run): stop configuring and start now
                with what is already set. */}
            {mode === "first" && step >= STEP_DETAIL_START && (
              <button className={linkBtn} onClick={finish}>
                {t("ここまでで使い始める")}</button>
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
        {(step === STEP_FINISH || step === STEP_DONE) && (
          <footer className="mt-6">
            <button className={ghostBtn} onClick={() => go(step - 1)}>
              {t("もどる")}</button>
          </footer>
        )}
      </div>
      </div>
    </div>
  );
}
