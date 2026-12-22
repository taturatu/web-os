import { APPS } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import { useInstallFlow } from "../lib/installFlow";
import AppIcon from "./AppIcon";
import { useIsMobile } from "../lib/useIsMobile";
import { updateSettings, useOsSettings, wallpaperOf } from "../lib/settings";
import WindowFrame from "./WindowFrame";
import Taskbar from "./Taskbar";
import StartMenu from "./StartMenu";
import PhoneShell from "./PhoneShell";
import { AppErrorBoundary } from "./AppErrorBoundary";
import BrowserApp from "../apps/BrowserApp";
import LinuxApp from "../apps/LinuxApp";
import AboutApp from "../apps/AboutApp";
import TerminalApp from "../apps/TerminalApp";
import NotepadApp from "../apps/NotepadApp";
import CodeEditorApp from "../apps/CodeEditorApp";
import FileManagerApp from "../apps/FileManagerApp";
import SettingsApp from "../apps/SettingsApp";
import CalculatorApp from "../apps/CalculatorApp";
import ClockApp from "../apps/ClockApp";
import CalendarApp from "../apps/CalendarApp";
import WeatherApp from "../apps/WeatherApp";
import TaskManagerApp from "../apps/TaskManagerApp";
import MusicApp from "../apps/MusicApp";
import PhotosApp from "../apps/PhotosApp";
import PaintApp from "../apps/PaintApp";
import CameraApp from "../apps/CameraApp";
import MinesweeperApp from "../apps/MinesweeperApp";
import SnakeApp from "../apps/SnakeApp";
import Game2048App from "../apps/Game2048App";
import MemoryApp from "../apps/MemoryApp";
import BreakoutApp from "../apps/BreakoutApp";
import OthelloApp from "../apps/OthelloApp";
import AppStoreApp from "../apps/AppStoreApp";
import WhatsNewApp from "../apps/WhatsNewApp";
import { UpdatePromptDialog, WhatsNewAutoOpener } from "./ShellOverlays";
import TodoApp from "../apps/TodoApp";
import PomodoroApp from "../apps/PomodoroApp";
import UnitConverterApp from "../apps/UnitConverterApp";
import QrCodeApp from "../apps/QrCodeApp";
import DiceApp from "../apps/DiceApp";
import MarkdownApp from "../apps/MarkdownApp";
import JsonFormatterApp from "../apps/JsonFormatterApp";
import PasswordGenApp from "../apps/PasswordGenApp";
import BmiApp from "../apps/BmiApp";
import ColorToolsApp from "../apps/ColorToolsApp";
import TextToolsApp from "../apps/TextToolsApp";
import ScratchApp from "../apps/ScratchApp";
import ServiceApp from "../apps/ServiceApp";
import VersionedApp from "./VersionedApp";
import { DYNAMIC_APPS } from "../apps/appVersions";
import { SERVICE_BY_ID } from "../apps/services";
import OchakoApp from "../apps/OchakoApp";
import OchaApp from "../apps/OchaApp";
import TranslateApp from "../apps/TranslateApp";
import { lazy, Suspense, useEffect, useState, type ComponentType, type LazyExoticComponent } from "react";

// The 100 additional apps live in genre packs under apps/packs/ and are
// code-split: each pack becomes its own chunk, loaded on first open.
function lazyPack<M extends Record<string, unknown>>(
  loader: () => Promise<M>,
  name: keyof M,
): LazyExoticComponent<ComponentType> {
  return lazy(async () => ({ default: (await loader())[name] as ComponentType }));
}
const money = () => import("../apps/packs/money");
const time = () => import("../apps/packs/time");
const calc = () => import("../apps/packs/calc");
const text = () => import("../apps/packs/text");
const dev = () => import("../apps/packs/dev");
const health = () => import("../apps/packs/health");
const life = () => import("../apps/packs/life");
const learn = () => import("../apps/packs/learn");
const musicP = () => import("../apps/packs/music");
const image = () => import("../apps/packs/image");
const games1 = () => import("../apps/packs/games1");
const games2 = () => import("../apps/packs/games2");
const games3 = () => import("../apps/packs/games3");
const games4 = () => import("../apps/packs/games4");
const fun = () => import("../apps/packs/fun");
const system2 = () => import("../apps/packs/system2");
const system3 = () => import("../apps/packs/system3");
const osapps = () => import("../apps/packs/osapps");
const files2 = () => import("../apps/packs/files2");
const media2 = () => import("../apps/packs/media2");
const prod = () => import("../apps/packs/prod");
const daily1 = () => import("../apps/packs/daily1");
const NEW_APPS: Record<string, LazyExoticComponent<ComponentType>> = {
  expense: lazyPack(money, "ExpenseApp"), loan: lazyPack(money, "LoanApp"),
  compound: lazyPack(money, "CompoundApp"), taxcalc: lazyPack(money, "TaxCalcApp"),
  splitbill: lazyPack(money, "SplitBillApp"), discount: lazyPack(money, "DiscountApp"),
  // currency is a DYNAMIC app (version-aware loader, see AppContentInner)
  savings: lazyPack(money, "SavingsApp"),
  worldclock: lazyPack(time, "WorldClockApp"), countdown: lazyPack(time, "CountdownApp"),
  agecalc: lazyPack(time, "AgeCalcApp"), datecalc: lazyPack(time, "DateCalcApp"),
  tzconvert: lazyPack(time, "TzConvertApp"), multitimer: lazyPack(time, "MultiTimerApp"),
  chessclock: lazyPack(time, "ChessClockApp"),
  scicalc: lazyPack(calc, "SciCalcApp"), baseconv: lazyPack(calc, "BaseConvApp"),
  roman: lazyPack(calc, "RomanApp"), fraction: lazyPack(calc, "FractionApp"),
  equation: lazyPack(calc, "EquationApp"), primes: lazyPack(calc, "PrimesApp"),
  gcdlcm: lazyPack(calc, "GcdLcmApp"), ratio: lazyPack(calc, "RatioApp"),
  percent: lazyPack(calc, "PercentApp"),
  diff: lazyPack(text, "DiffApp"), wordfreq: lazyPack(text, "WordFreqApp"),
  regex: lazyPack(text, "RegexApp"), urlcodec: lazyPack(text, "UrlCodecApp"),
  htmlentity: lazyPack(text, "HtmlEntityApp"), csvjson: lazyPack(text, "CsvJsonApp"),
  zenkaku: lazyPack(text, "ZenkakuApp"), kana: lazyPack(text, "KanaApp"),
  morse: lazyPack(text, "MorseApp"), dummytext: lazyPack(text, "DummyTextApp"),
  hash: lazyPack(dev, "HashApp"), uuid: lazyPack(dev, "UuidApp"),
  pwcheck: lazyPack(dev, "PwCheckApp"), htmlpreview: lazyPack(dev, "HtmlPreviewApp"),
  gradient: lazyPack(dev, "GradientApp"), asciiart: lazyPack(dev, "AsciiArtApp"),
  barcode: lazyPack(dev, "BarcodeApp"),
  tdee: lazyPack(health, "TdeeApp"), bodyfat: lazyPack(health, "BodyFatApp"),
  pace: lazyPack(health, "PaceApp"), weightlog: lazyPack(health, "WeightLogApp"),
  bplog: lazyPack(health, "BpLogApp"), waterlog: lazyPack(health, "WaterLogApp"),
  sleepcalc: lazyPack(health, "SleepCalcApp"), breathing: lazyPack(health, "BreathingApp"),
  habit: lazyPack(life, "HabitApp"), booklog: lazyPack(life, "BookLogApp"),
  duedate: lazyPack(life, "DueDateApp"), petage: lazyPack(life, "PetAgeApp"),
  wareki: lazyPack(life, "WarekiApp"), cooking: lazyPack(life, "CookingApp"),
  shoesize: lazyPack(life, "ShoeSizeApp"), fuel: lazyPack(life, "FuelApp"),
  flashcards: lazyPack(learn, "FlashcardsApp"), mathdrill: lazyPack(learn, "MathDrillApp"),
  kanjiquiz: lazyPack(learn, "KanjiQuizApp"), englishquiz: lazyPack(learn, "EnglishQuizApp"),
  prefquiz: lazyPack(learn, "PrefQuizApp"), capitalquiz: lazyPack(learn, "CapitalQuizApp"),
  periodictable: lazyPack(learn, "PeriodicTableApp"), typingtest: lazyPack(learn, "TypingTestApp"),
  metronome: lazyPack(musicP, "MetronomeApp"), piano: lazyPack(musicP, "PianoApp"),
  drumpad: lazyPack(musicP, "DrumPadApp"), tuner: lazyPack(musicP, "TunerApp"),
  pitchtraining: lazyPack(musicP, "PitchTrainingApp"), ambient: lazyPack(musicP, "AmbientApp"),
  imgfilter: lazyPack(image, "ImgFilterApp"), imgresize: lazyPack(image, "ImgResizeApp"),
  imgconvert: lazyPack(image, "ImgConvertApp"), pixelart: lazyPack(image, "PixelArtApp"),
  imgcolorpick: lazyPack(image, "ImgColorPickApp"), collage: lazyPack(image, "CollageApp"),
  simon: lazyPack(games1, "SimonApp"), lightsout: lazyPack(games1, "LightsOutApp"),
  mastermind: lazyPack(games1, "MastermindApp"), hangman: lazyPack(games1, "HangmanApp"),
  wordle: lazyPack(games1, "WordleApp"), sudoku: lazyPack(games1, "SudokuApp"),
  nonogram: lazyPack(games1, "NonogramApp"), hanoi: lazyPack(games1, "HanoiApp"),
  gomoku: lazyPack(games2, "GomokuApp"), connect4: lazyPack(games2, "Connect4App"),
  flappy: lazyPack(games2, "FlappyApp"), pong: lazyPack(games2, "PongApp"),
  mole: lazyPack(games2, "MoleApp"), slots: lazyPack(games2, "SlotsApp"),
  blackjack: lazyPack(games2, "BlackjackApp"), highlow: lazyPack(games2, "HighLowApp"),
  slidepuzzle: lazyPack(games3, "SlidePuzzleApp"), flood: lazyPack(games3, "FloodApp"),
  pegsolitaire: lazyPack(games3, "PegSolitaireApp"), colormatch: lazyPack(games3, "ColorMatchApp"),
  reaction: lazyPack(games3, "ReactionApp"), aim: lazyPack(games3, "AimApp"),
  stacker: lazyPack(games3, "StackerApp"), oddone: lazyPack(games3, "OddOneApp"),
  nummemory: lazyPack(games3, "NumberMemoryApp"),
  gridmemory: lazyPack(games4, "GridMemoryApp"), tictactoe: lazyPack(games4, "TicTacToeApp"),
  dotsboxes: lazyPack(games4, "DotsBoxesApp"), war: lazyPack(games4, "WarApp"),
  baccarat: lazyPack(games4, "BaccaratApp"), roulette: lazyPack(games4, "RouletteApp"),
  yacht: lazyPack(games4, "YachtApp"), shooter: lazyPack(games4, "ShooterApp"),
  stroop: lazyPack(games4, "StroopApp"),
  omikuji: lazyPack(fun, "OmikujiApp"), bingo: lazyPack(fun, "BingoApp"),
  teamsplit: lazyPack(fun, "TeamSplitApp"), scoreboard: lazyPack(fun, "ScoreboardApp"),
  voicerec: lazyPack(fun, "VoiceRecApp"), tts: lazyPack(fun, "TtsApp"),
  emoji: lazyPack(fun, "EmojiApp"),
  sysmonitor: lazyPack(system2, "SysMonitorApp"), storageinfo: lazyPack(system2, "StorageInfoApp"),
  deviceinfo: lazyPack(system2, "DeviceInfoApp"), battery: lazyPack(system2, "BatteryApp"),
  network: lazyPack(system2, "NetworkApp"), permissions: lazyPack(system2, "PermissionsApp"),
  sensors: lazyPack(system2, "SensorsApp"), avcheck: lazyPack(system2, "AvCheckApp"),
  clipboardhist: lazyPack(system3, "ClipboardApp"), notifcenter: lazyPack(system3, "NotificationsApp"),
  recentapps: lazyPack(system3, "RecentAppsApp"), quicksettings: lazyPack(system3, "QuickSettingsApp"),
  backup: lazyPack(system3, "BackupApp"), stickynotes: lazyPack(system3, "StickyApp"),
  speechmemo: lazyPack(system3, "SpeechMemoApp"), eyedropper: lazyPack(system3, "EyeDropperApp"),
  users: lazyPack(osapps, "UsersApp"), wallpapers: lazyPack(osapps, "WallpapersApp"),
  vault: lazyPack(osapps, "VaultApp"),
  vfiles: lazyPack(files2, "VFilesApp"), trash: lazyPack(files2, "TrashApp"),
  ziptool: lazyPack(files2, "ZipToolApp"),
  imgview: lazyPack(media2, "ImgViewApp"), videoplayer: lazyPack(media2, "VideoPlayerApp"),
  audioplayer: lazyPack(media2, "AudioPlayerApp"), pdfview: lazyPack(media2, "PdfViewApp"),
  qrscan: lazyPack(media2, "QrScanApp"), screenrec: lazyPack(media2, "ScreenRecApp"),
  contacts: lazyPack(prod, "ContactsApp"), spreadsheet: lazyPack(prod, "SpreadsheetApp"),
  sokoban: lazyPack(daily1, "SokobanApp"), shoppinglist: lazyPack(daily1, "ShoppingListApp"),
  intervaltimer: lazyPack(daily1, "IntervalTimerApp"), cipher: lazyPack(daily1, "CipherApp"),
};

function AppContentInner({ appId }: { appId: string }) {
  const service = SERVICE_BY_ID[appId];
  if (service) {
    return <ServiceApp service={service} />;
  }
  // Dynamic apps load through the version-aware loader so an app
  // update can land inside this tab without a page reload
  // (lib/appUpdates.ts). Checked before the build-time lazy packs.
  if (DYNAMIC_APPS[appId]) {
    return <VersionedApp appId={appId} />;
  }
  const NewApp = NEW_APPS[appId];
  if (NewApp) {
    return (
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-sm text-slate-300">
            読み込み中…
          </div>
        }
      >
        <NewApp />
      </Suspense>
    );
  }
  switch (appId) {
    case "browser":
      return <BrowserApp />;
    case "appstore":
      return <AppStoreApp />;
    case "whatsnew":
      return <WhatsNewApp />;
    case "linux":
      return <LinuxApp />;
    case "scratch":
      return <ScratchApp />;
    case "ochako":
      return <OchakoApp />;
    case "ocha":
      return <OchaApp />;
    case "translate":
      return <TranslateApp />;
    case "terminal":
      return <TerminalApp />;
    case "notepad":
      return <NotepadApp />;
    case "codeeditor":
      return <CodeEditorApp />;
    case "files":
      return <FileManagerApp />;
    case "settings":
      return <SettingsApp />;
    case "calculator":
      return <CalculatorApp />;
    case "clock":
      return <ClockApp />;
    case "calendar":
      return <CalendarApp />;
    case "weather":
      return <WeatherApp />;
    case "taskmanager":
      return <TaskManagerApp />;
    case "music":
      return <MusicApp />;
    case "photos":
      return <PhotosApp />;
    case "paint":
      return <PaintApp />;
    case "camera":
      return <CameraApp />;
    case "minesweeper":
      return <MinesweeperApp />;
    case "snake":
      return <SnakeApp />;
    case "game2048":
      return <Game2048App />;
    case "memory":
      return <MemoryApp />;
    case "breakout":
      return <BreakoutApp />;
    case "othello":
      return <OthelloApp />;
    case "todo":
      return <TodoApp />;
    case "pomodoro":
      return <PomodoroApp />;
    case "unitconverter":
      return <UnitConverterApp />;
    case "qrcode":
      return <QrCodeApp />;
    case "dice":
      return <DiceApp />;
    case "markdown":
      return <MarkdownApp />;
    case "jsonformatter":
      return <JsonFormatterApp />;
    case "passwordgen":
      return <PasswordGenApp />;
    case "bmi":
      return <BmiApp />;
    case "colortools":
      return <ColorToolsApp />;
    case "texttools":
      return <TextToolsApp />;
    default:
      return <AboutApp />;
  }
}

function AppContent({ appId }: { appId: string }) {
  // Confine app crashes / lazy-chunk failures to the app's own window
  // instead of unmounting the whole OS (blank white page).
  return (
    <AppErrorBoundary appId={appId}>
      <AppContentInner appId={appId} />
    </AppErrorBoundary>
  );
}

function DesktopInner() {
  const wm = useWindowManager();
  const settings = useOsSettings();
  const wallpaper = wallpaperOf(settings);
  const { installed } = useInstalledApps();
  const { justInstalled } = useInstallFlow();
  const isMobile = useIsMobile();
  // Only installed apps appear on the desktop (install more in App Store).
  const visibleApps = APPS.filter((a) => installed.includes(a.id));

  // Phone-width viewports always get the smartphone shell, even when the
  // persisted shellMode is still "desktop" (the default): a phone must
  // never be greeted by PC-style floating windows. The phone shell's
  // "デスクトップ" button opts back into the desktop shell for this
  // session only; a reload (or re-picking a shell mode in Settings)
  // returns to the phone shell.
  const [sessionDesktop, setSessionDesktop] = useState(false);
  useEffect(() => {
    setSessionDesktop(false);
  }, [settings.shellMode]);
  const phoneActive = !sessionDesktop && (settings.shellMode === "phone" || isMobile);

  // Smartphone mode: a completely different shell (home grid + dock +
  // full-screen apps) over the same window manager and app content.
  if (phoneActive) {
    return (
      <PhoneShell
        renderApp={(appId) => <AppContent appId={appId} />}
        onExitToDesktop={() => {
          if (isMobile) setSessionDesktop(true);
          else updateSettings({ shellMode: "desktop" });
        }}
      />
    );
  }

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${wallpaper.className}`}
      style={
        settings.wallpaperImage
          ? {
              backgroundImage: `url(${settings.wallpaperImage})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) wm.setStartOpen(false);
      }}
    >
      {/* wallpaper glow accents */}
      <div className={`pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full blur-3xl ${wallpaper.glowA}`} />
      <div className={`pointer-events-none absolute -bottom-40 right-10 h-[28rem] w-[28rem] rounded-full blur-3xl ${wallpaper.glowB}`} />

      {/* desktop icons: column-flow grid so all apps fit and wrap.
          On phones (≤480px): a row-flow 4-column grid with big tap targets
          that scrolls vertically instead. */}
      <div
        className={
          isMobile
            ? "absolute inset-x-1 top-1 grid grid-cols-4 gap-1 overflow-y-auto pb-16"
            : "absolute left-2 top-2 grid grid-flow-col gap-1"
        }
        style={
          isMobile
            ? { maxHeight: "calc(100% - 3rem)" }
            : {
                gridTemplateRows: "repeat(auto-fill, 5.75rem)",
                maxHeight: "calc(100% - 4rem)",
                maxWidth: "calc(100% - 1rem)",
              }
        }
      >
        {visibleApps.map((app) => (
          <button
            key={app.id}
            className={`flex flex-col items-center justify-start gap-1 rounded-xl px-2 py-2 text-slate-100 hover:bg-white/10 focus:bg-white/15 ${
              isMobile ? "h-24 w-full" : "h-[5.75rem] w-24"
            }`}
            onDoubleClick={() => wm.openWindow(app.id, app.title, app.icon)}
            onClick={(e) => {
              // Single click also opens on touch devices (no double-tap detect).
              if (e.detail === 1 && matchMedia("(pointer: coarse)").matches) {
                wm.openWindow(app.id, app.title, app.icon);
              }
            }}
            title={`Double-click to open ${app.title}`}
          >
            <AppIcon
              appId={app.id}
              size={isMobile ? 52 : 44}
              className={justInstalled.has(app.id) ? "app-just-installed" : ""}
            />
            <span className="w-full truncate text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
              {app.title}
            </span>
          </button>
        ))}
      </div>

      <p className="pointer-events-none absolute bottom-16 right-4 select-none text-right text-xs text-white/40">
        Web OS — double-click an icon, or use the Start menu
      </p>

      {/* windows */}
      {wm.windows.map((win) => (
        <WindowFrame key={win.id} win={win}>
          <AppContent appId={win.appId} />
        </WindowFrame>
      ))}

      <StartMenu />
      <Taskbar />

      {/* night light: warm tint over the whole OS (pointer-transparent) */}
      {settings.nightLight && (
        <div className="pointer-events-none absolute inset-0 z-[10001] bg-amber-500/15 mix-blend-multiply" />
      )}
    </div>
  );
}

/**
 * Desktop plus the shell overlays that must work over BOTH the
 * desktop and phone shells: the What's New auto-opener (a landed
 * update opens the showcase window once) and the back-online
 * background-download prompt.
 */
export default function Desktop() {
  return (
    <>
      <DesktopInner />
      <WhatsNewAutoOpener />
      <UpdatePromptDialog />
    </>
  );
}
