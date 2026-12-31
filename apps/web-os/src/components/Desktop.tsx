import { APPS, GENRES, HIDDEN_APPS, appById, appTitle, genreOf, type AppDef } from "../apps/registry";
import { useWindowManager } from "../wm/WindowManager";
import { useInstalledApps } from "../lib/installedApps";
import {
  isSupporterAppUnlocked,
  loadSupporterState,
  useSupporterAppUnlocked,
} from "../lib/supporterRewards";
import { useDevMode } from "../lib/devMode";
import { useInstallFlow } from "../lib/installFlow";
import AppIcon, { LucideGlyph } from "./AppIcon";
import { useIsMobile, useIsNarrowPhone, useIsShortScreen, useIsWide2xl } from "../lib/useIsMobile";
import {
  EXCLUSIVE_WALLPAPERS,
  SHARE_WALLPAPERS,
  SHELL_THEMES,
  WALLPAPERS,
  desktopIconSizeOf,
  desktopStyleOf,
  getSettings,
  loadWallpaperLinkState,
  restoreWindowsOf,
  resolveInitialDesktopIcons,
  saveWallpaperLinkState,
  setShellTheme,
  shellThemeOf,
  themeDefaultWallpaperId,
  updateSettings,
  useOsSettings,
  wallpaperFxFilter,
  wallpaperLooksCustomized,
  wallpaperOf,
  wallpaperSignature,
  type ShellTheme,
} from "../lib/settings";
import { LIVE_WALLPAPERS } from "../lib/liveWallpaper";
import { applyOsSkin, findOsSkin } from "../lib/osSkins";
import { OS_ACTION_EVENT, type OsAction } from "../lib/osActions";
import { shareToNotepad } from "../lib/share";
import { setSfxEnabled } from "../lib/sfx";
import {
  clearMiniAppHash,
  hashHasMiniAppPayload,
  miniAppPayloadFromHash,
  stashPendingMiniApp,
} from "../lib/miniAppShare";
import { GuidedTourHost } from "./GuidedTour";
import { toggleWindowOverview } from "./WindowOverview";
import "../lib/i18n/wave6";
import WindowFrame from "./WindowFrame";
import Taskbar from "./Taskbar";
import StartMenu from "./StartMenu";
import PinMenuHost from "./PinMenu";
import CustomIconPickerHost from "./CustomIconPicker";
import QuickDock from "./QuickDock";
import QuickFeedbackCard from "./QuickFeedbackCard";
import DiscoverBar from "./DiscoverBar";
import { setActivityTheme } from "../lib/activityAnalytics";
import { requestIconPicker } from "../lib/customIcons";
import WindowOverview from "./WindowOverview";
import DesksOverview from "./DesksOverview";
import FileLinkPrompt from "./FileLinkPrompt";
import { maybeAutoRestorePoint } from "../lib/restorePoints";
import { maybeWeeklyRestorePoint } from "../lib/backupSchedule";
import SnapAssist from "./SnapAssist";
import StageManagerStrip from "./StageManagerStrip";
import {
  switchWorkspace,
  syncWorkspaces,
  useWorkspaceState,
  useWorkspaceVersion,
  workspaceCount,
  workspaceOf,
} from "../lib/workspaces";
import PhoneShell from "./PhoneShell";
import {
  HomeFolderSheets,
  useHomeFolders,
  useLongPress,
  type HomeSheet,
} from "./homeFolders";
import { AppErrorBoundary } from "./AppErrorBoundary";
import BrowserApp from "../apps/BrowserApp";
import LinuxApp from "../apps/LinuxApp";
import AndroidApp from "../apps/AndroidApp";
import AboutApp from "../apps/AboutApp";
import FeedbackApp from "../apps/FeedbackApp";
import SupportApp from "../apps/SupportApp";
import SupporterRoomApp from "../apps/SupporterRoomApp";
import RxPanelApp from "../apps/RxPanelApp";
import MediaConvertApp from "../apps/MediaConvertApp";
import OfflineAiApp from "../apps/OfflineAiApp";
import AirdropApp from "../apps/AirdropApp";
import RssReaderApp from "../apps/RssReaderApp";
import WhiteboardApp from "../apps/WhiteboardApp";
import SlidesApp from "../apps/SlidesApp";
import PartyApp from "../apps/PartyApp";
import VideoEditorApp from "../apps/VideoEditorApp";
import VoiceFxApp from "../apps/VoiceFxApp";
import WebClipperApp from "../apps/WebClipperApp";
import EbookApp from "../apps/EbookApp";
import GadgetApp from "../apps/GadgetApp";
import AppStudioApp from "../apps/AppStudioApp";
import AchievementsApp from "../apps/AchievementsApp";
import SnipApp from "../apps/SnipApp";
import AiConciergeApp from "../apps/AiConciergeApp";
import { useAchievementTracker } from "../lib/achievements";
import { useUsageStatsTracker } from "../lib/usageStats";
import TerminalApp from "../apps/TerminalApp";
import NotepadApp from "../apps/NotepadApp";
import CodeEditorApp from "../apps/CodeEditorApp";
import DevStudioApp from "../apps/DevStudioApp";
import MusicStudioApp from "../apps/MusicStudioApp";
import FileManagerApp from "../apps/FileManagerApp";
import SettingsApp from "../apps/SettingsApp";
import ChromeosSettingsApp from "../apps/ChromeosSettingsApp";
import { useChromebookMode } from "../lib/chromebookMode";
import CalculatorApp from "../apps/CalculatorApp";
import ClockApp from "../apps/ClockApp";
import CalendarApp from "../apps/CalendarApp";
import WeatherApp from "../apps/WeatherApp";
import TaskManagerApp from "../apps/TaskManagerApp";
import RoutinesApp from "../apps/RoutinesApp";
import MusicApp from "../apps/MusicApp";
import PhotosApp from "../apps/PhotosApp";
import PaintApp from "../apps/PaintApp";
import CameraApp from "../apps/CameraApp";
import KeyboardShortcutsApp from "../apps/KeyboardShortcutsApp";
import ExploreApp from "../apps/ExploreApp";
import MinesweeperApp from "../apps/MinesweeperApp";
import SnakeApp from "../apps/SnakeApp";
import Game2048App from "../apps/Game2048App";
import MemoryApp from "../apps/MemoryApp";
import BreakoutApp from "../apps/BreakoutApp";
import OthelloApp from "../apps/OthelloApp";
import AppStoreApp from "../apps/AppStoreApp";
import WhatsNewApp from "../apps/WhatsNewApp";
import { UpdatePromptDialog, WhatsNewAutoOpener } from "./ShellOverlays";
import MiniPlayer from "./MiniPlayer";
import Screensaver from "./Screensaver";
import FakeCrash from "./FakeCrash";
import LiveWallpaper from "./LiveWallpaper";
import { isLiveWallpaperId } from "../lib/liveWallpaper";
import ShellHotkeys from "./ShellHotkeys";
import DesktopWidgets from "./DesktopWidgets";
import {
  loadPinnedSites,
  subscribePinnedSites,
  unpinSite,
  type PinnedSite,
} from "../lib/pinnedSites";
import { isPinnedApp, loadPinnedApps, togglePinnedApp } from "../lib/pinnedApps";
import { loadRecents } from "../lib/recents";
import { postNotification } from "../lib/notify";
import {
  hideDesktopApps,
  pickTidyCandidates,
  showAllDesktopApps,
  useHiddenDesktopApps,
} from "../lib/desktopVisibility";
import { BROWSER_OPEN_URL_EVENT, requestBrowserOpen } from "../lib/browserIntent";
import TodoApp from "../apps/TodoApp";
import PomodoroApp from "../apps/PomodoroApp";
import UnitConverterApp from "../apps/UnitConverterApp";
import QrCodeApp from "../apps/QrCodeApp";
import DiceApp from "../apps/DiceApp";
import MarkdownApp from "../apps/MarkdownApp";
import JsonFormatterApp from "../apps/JsonFormatterApp";
import DevConsoleApp from "../apps/DevConsoleApp";
import PasswordGenApp from "../apps/PasswordGenApp";
import BmiApp from "../apps/BmiApp";
import ColorToolsApp from "../apps/ColorToolsApp";
import TextToolsApp from "../apps/TextToolsApp";
import ScratchApp from "../apps/ScratchApp";
import WebProxyApp from "../apps/WebProxyApp";
import OonabeApp from "../apps/OonabeApp";
import ServiceApp from "../apps/ServiceApp";
import UserAppRunner from "../apps/UserAppRunner";
import { USERAPP_PREFIX, useUserAppDefs } from "../lib/devProjects";
import VersionedApp from "./VersionedApp";
import { signalShellReady } from "../lib/boot";
import { DYNAMIC_APPS } from "../apps/appVersions";
import { SERVICE_BY_ID } from "../apps/services";
import OchakoApp from "../apps/OchakoApp";
import OchaApp from "../apps/OchaApp";
import TranslateApp from "../apps/TranslateApp";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { loadPackComponent } from "../lib/loadRetry";
import { reportChunkFailure } from "../lib/chunkRecovery";

import { t } from "../lib/i18n";
import "../lib/i18n/wave7";
import { peekDeepLink, takeDeepLinkApp } from "../lib/deepLink";
import {
  loadStartupApps,
  STARTUP_DELAY_MS,
  STARTUP_STAGGER_MS,
} from "../lib/startupApps";
import { OPEN_APP_EVENT, openVfsFile, requestOpenApp } from "../lib/openWith";
import { vfsList, type VFile } from "../lib/vfs";
import { hasVfsDrag, resolveVfsDropFile, vfsFileKind } from "../lib/vfsDrop";
import {
  desktopTrashCount,
  emptyDesktopTrash,
  moveFilesToTrash,
} from "../lib/desktopTrash";
import {
  clampIconPos,
  deoverlapIconPositions,
  loadAutoArrange,
  loadIconPositions,
  saveAutoArrange,
  saveIconPositions,
  type IconPos,
  type IconPosMap,
} from "../lib/desktopLayout";
import { useHomeDrag } from "../lib/homeDrag";
import { subscribeVault } from "../lib/dataVault";
import "../lib/i18n/wave9";
import { hashHasSharePayload } from "../lib/devShare";
import { dragHasHostFiles, saveDroppedFilesToDesktop } from "../lib/desktopDrop";
import "../lib/i18n/wave8";
import { loadSavedWindows, saveWindows } from "../lib/sessionRestore";
import { exitGuestMode, isGuestSession } from "../lib/users";
import { I18nText } from "./I18nText";
import { useRoutineEngine } from "./RoutineEngine";
// The 100 additional apps live in genre packs under apps/packs/ and are
// code-split: each pack becomes its own chunk, loaded on first open.
//
// Loading goes through lib/loadRetry (load-retry1): a transient chunk
// failure (uncached pack + network flap → the SW answers 504) is
// retried in place with backoff instead of leaving a broken window
// (title bar only / a raw "Cannot read properties of undefined"
// error, which is what the swallowed vite:preloadError produced via
// React.lazy). The loaded component is cached per app at module
// level, so repeat opens are instant and concurrent windows share
// one in-flight load. If every attempt fails, the window shows a
// plain failure note with a manual retry button — never raw error
// text.
function lazyPack<M extends Record<string, unknown>>(
  loader: () => Promise<M>,
  name: keyof M,
): ComponentType {
  let cached: ComponentType | null = null;
  let inflight: Promise<ComponentType> | null = null;
  const load = (): Promise<ComponentType> => {
    if (cached) return Promise.resolve(cached);
    if (!inflight) {
      inflight = loadPackComponent(loader, name, String(name))
        .then((c) => {
          cached = c;
          return c;
        })
        .catch((e) => {
          inflight = null;
          throw e;
        });
    }
    return inflight;
  };
  return function PackAppHost() {
    const [Comp, setComp] = useState<ComponentType | null>(() => cached);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (cached) {
        setComp(() => cached);
        return;
      }
      let alive = true;
      setFailed(false);
      load()
        .then((c) => {
          if (alive) setComp(() => c);
        })
        .catch(() => {
          if (alive) setFailed(true);
          // Same escalation as VersionedApp: the managed retries
          // are exhausted, and a session-poisoned module map makes
          // this window's manual retry a dead end — hand over to
          // chunkRecovery's guarded reload / banner (2026-12-02).
          reportChunkFailure("pack-app-load");
        });
      return () => {
        alive = false;
      };
    }, [attempt]);
    if (Comp) return <Comp />;
    if (failed) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-200">
          <div className="text-3xl"><LucideGlyph name="triangle-alert" size={30} /></div>
          <div className="text-sm font-medium">
            {t("アプリの読み込みに失敗しました")}</div>
          <button
            className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
            onClick={() => setAttempt((a) => a + 1)}
          >
            {t("再試行")}</button>
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-300">
        {t("読み込み中…")}</div>
    );
  };
}
/**
 * Lazy host for single (default-export) apps whose dependency weight
 * must not ride the shell entry chunk (perf-split1, 2026-12-17): the
 * PDF workbench (pdf-lib + pdf.js ≈ 1.5 MB rendered), the 3D viewer
 * (three ≈ 1.1 MB), the VNC remote (noVNC ≈ 0.7 MB) and the NES
 * emulator (jsnes ≈ 0.2 MB) were statically imported here, so every
 * boot parsed ~3.4 MB of code that is only needed when one of those
 * windows opens. Same loading contract as lazyPack above (retry via
 * lib/loadRetry, plain failure note with a manual retry button,
 * module-level cache so repeat opens are instant).
 */
function lazyDefault(
  loader: () => Promise<Record<string, unknown>>,
): ComponentType {
  let cached: ComponentType | null = null;
  let inflight: Promise<ComponentType> | null = null;
  const load = (): Promise<ComponentType> => {
    if (cached) return Promise.resolve(cached);
    if (!inflight) {
      inflight = loadPackComponent(loader, "default", "default")
        .then((c) => {
          cached = c;
          return c;
        })
        .catch((e) => {
          inflight = null;
          throw e;
        });
    }
    return inflight;
  };
  return function LazyDefaultHost() {
    const [Comp, setComp] = useState<ComponentType | null>(() => cached);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (cached) {
        setComp(() => cached);
        return;
      }
      let alive = true;
      setFailed(false);
      load()
        .then((c) => {
          if (alive) setComp(() => c);
        })
        .catch(() => {
          if (alive) setFailed(true);
          reportChunkFailure("single-app-load");
        });
      return () => {
        alive = false;
      };
    }, [attempt]);
    if (Comp) return <Comp />;
    if (failed) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-900 px-6 text-center text-slate-200">
          <div className="text-3xl"><LucideGlyph name="triangle-alert" size={30} /></div>
          <div className="text-sm font-medium">
            {t("アプリの読み込みに失敗しました")}</div>
          <button
            className="rounded bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500"
            onClick={() => setAttempt((a) => a + 1)}
          >
            {t("再試行")}</button>
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-300">
        {t("読み込み中…")}</div>
    );
  };
}

const PdfWorkbenchApp = lazyDefault(() => import("../apps/PdfWorkbenchApp"));
const EmulatorApp = lazyDefault(() => import("../apps/EmulatorApp"));
const RemoteApp = lazyDefault(() => import("../apps/RemoteApp"));
const Model3dApp = lazyDefault(() => import("../apps/Model3dApp"));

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
const daily2 = () => import("../apps/packs/daily2");
const daily3 = () => import("../apps/packs/daily3");
const daily4 = () => import("../apps/packs/daily4");
const daily5 = () => import("../apps/packs/daily5");
const daily6 = () => import("../apps/packs/daily6");
const daily7 = () => import("../apps/packs/daily7");
const daily8 = () => import("../apps/packs/daily8");
const daily9 = () => import("../apps/packs/daily9");
const daily10 = () => import("../apps/packs/daily10");
const daily11 = () => import("../apps/packs/daily11");
const daily12 = () => import("../apps/packs/daily12");
const daily13 = () => import("../apps/packs/daily13");
const daily14 = () => import("../apps/packs/daily14");
const daily15 = () => import("../apps/packs/daily15");
const daily16 = () => import("../apps/packs/daily16");
const daily17 = () => import("../apps/packs/daily17");
const daily18 = () => import("../apps/packs/daily18");
const daily19 = () => import("../apps/packs/daily19");
const daily20 = () => import("../apps/packs/daily20");
const daily22 = () => import("../apps/packs/daily22");
const daily23 = () => import("../apps/packs/daily23");
const daily24 = () => import("../apps/packs/daily24");
const daily25 = () => import("../apps/packs/daily25");
const daily26 = () => import("../apps/packs/daily26");
const daily27 = () => import("../apps/packs/daily27");
const daily28 = () => import("../apps/packs/daily28");
const newmedia = () => import("../apps/packs/newmedia");
const newhealth = () => import("../apps/packs/newhealth");
const newtool = () => import("../apps/packs/newtool");
const newlearn = () => import("../apps/packs/newlearn");
const newgame2 = () => import("../apps/packs/newgame2");
const newgame1 = () => import("../apps/packs/newgame1");
const newfun = () => import("../apps/packs/newfun");
const newlife = () => import("../apps/packs/newlife");
const newcalc = () => import("../apps/packs/newcalc");
const wave10sys = () => import("../apps/packs/wave10sys");
const wave10a = () => import("../apps/packs/wave10a");
const wave10b = () => import("../apps/packs/wave10b");
const wave10g = () => import("../apps/packs/wave10g");
const consol_game = () => import("../apps/packs/consol-game");
const consol_calc = () => import("../apps/packs/consol-calc");
const consol_learn = () => import("../apps/packs/consol-learn");
const consol_fun = () => import("../apps/packs/consol-fun");
const consol_health = () => import("../apps/packs/consol-health");
const consol_life = () => import("../apps/packs/consol-life");
const consol_tools = () => import("../apps/packs/consol-tools");
const NEW_APPS: Record<string, ComponentType> = {
  expense: lazyPack(money, "ExpenseApp"), loan: lazyPack(money, "LoanApp"),
  compound: lazyPack(money, "CompoundApp"), taxcalc: lazyPack(money, "TaxCalcApp"),
  splitbill: lazyPack(money, "SplitBillApp"), discount: lazyPack(money, "DiscountApp"),
  // currency is a DYNAMIC app (version-aware loader, see AppContentInner)
  savings: lazyPack(money, "SavingsApp"),
  worldclock: lazyPack(time, "WorldClockApp"),
  scicalc: lazyPack(calc, "SciCalcApp"),
  diff: lazyPack(text, "DiffApp"),
  regex: lazyPack(text, "RegexApp"),
  hash: lazyPack(dev, "HashApp"),
  tdee: lazyPack(health, "TdeeApp"), weightlog: lazyPack(health, "WeightLogApp"), waterlog: lazyPack(health, "WaterLogApp"), breathing: lazyPack(health, "BreathingApp"),
  habit: lazyPack(life, "HabitApp"), booklog: lazyPack(life, "BookLogApp"),
  wareki: lazyPack(life, "WarekiApp"),
  flashcards: lazyPack(learn, "FlashcardsApp"),
  periodictable: lazyPack(learn, "PeriodicTableApp"), typingtest: lazyPack(learn, "TypingTestApp"),
  metronome: lazyPack(musicP, "MetronomeApp"), piano: lazyPack(musicP, "PianoApp"),
  drumpad: lazyPack(musicP, "DrumPadApp"), tuner: lazyPack(musicP, "TunerApp"), ambient: lazyPack(musicP, "AmbientApp"),
  imgfilter: lazyPack(image, "ImgFilterApp"), imgresize: lazyPack(image, "ImgResizeApp"),
  imgconvert: lazyPack(image, "ImgConvertApp"), pixelart: lazyPack(image, "PixelArtApp"), collage: lazyPack(image, "CollageApp"), sudoku: lazyPack(games1, "SudokuApp"),
  gomoku: lazyPack(games2, "GomokuApp"),
  blackjack: lazyPack(games2, "BlackjackApp"),
  omikuji: lazyPack(fun, "OmikujiApp"), scoreboard: lazyPack(fun, "ScoreboardApp"),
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
  fridge: lazyPack(daily2, "FridgeApp"), tournament: lazyPack(daily2, "TournamentApp"), subsc: lazyPack(daily3, "SubscApp"),
  recipebox: lazyPack(daily4, "RecipeboxApp"), studylog: lazyPack(daily7, "StudylogApp"),
  vocab: lazyPack(daily8, "VocabApp"), packlist: lazyPack(daily8, "PacklistApp"),
  kanban: lazyPack(daily9, "KanbanApp"), mealplan: lazyPack(daily9, "MealplanApp"),
  mindmap: lazyPack(daily10, "MindmapApp"), moonphase: lazyPack(daily13, "MoonphaseApp"),
  poilog: lazyPack(daily17, "PoilogApp"),
  furusato: lazyPack(daily17, "FurusatoApp"),
  daycounter: lazyPack(daily22, "DaycounterApp"),
  sleepcalc: lazyPack(daily22, "SleepcalcApp"),
  decisionwheel: lazyPack(daily22, "DecisionwheelApp"),
  postage: lazyPack(daily23, "PostageApp"), karaokelist: lazyPack(daily23, "KaraokelistApp"), mahjongscore: lazyPack(daily23, "MahjongscoreApp"),
  dewpoint: lazyPack(daily24, "DewpointApp"), parkingfee: lazyPack(daily24, "ParkingfeeApp"), haikucount: lazyPack(daily24, "HaikucountApp"),
  otoshidama: lazyPack(daily25, "OtoshidamaApp"), dofcalc: lazyPack(daily25, "DofcalcApp"), bpmdelay: lazyPack(daily25, "BpmdelayApp"),
  evrange: lazyPack(daily26, "EvrangeApp"), bakerspercent: lazyPack(daily26, "BakerspercentApp"), fukubukuro: lazyPack(daily26, "FukubukuroApp"),
  thawtime: lazyPack(daily27, "ThawtimeApp"), pipefreeze: lazyPack(daily27, "PipefreezeApp"), sobaamount: lazyPack(daily27, "SobaamountApp"),
  mochicalc: lazyPack(daily28, "MochicalcApp"), sunrise: lazyPack(daily28, "SunriseApp"), karuta: lazyPack(daily28, "KarutaApp"),
  salary: lazyPack(newcalc, "SalaryApp"),
  // Wave 10 (2026-12-14)
  hubcalc: lazyPack(wave10sys, "HubCalcApp"), keywallet: lazyPack(wave10sys, "KeywalletApp"),
  // Wave 11 (2026-12-15)
  hubgame: lazyPack(wave10sys, "HubGameApp"), hublife: lazyPack(wave10sys, "HubLifeApp"),
  hubtext: lazyPack(wave10sys, "HubTextApp"), hubdev: lazyPack(wave10sys, "HubDevApp"),
  hublearn: lazyPack(wave10sys, "HubLearnApp"),
  hintseed: lazyPack(wave10sys, "HintseedApp"),
  docs3: lazyPack(wave10a, "Docs3App"), quizlab: lazyPack(wave10a, "QuizlabApp"),
  majority: lazyPack(wave10a, "MajorityApp"), topicwatch: lazyPack(wave10a, "TopicwatchApp"),
  deskbreak: lazyPack(wave10b, "DeskbreakApp"),
  sellassist: lazyPack(wave10b, "SellassistApp"), namebuilder: lazyPack(wave10b, "NamebuilderApp"),
  medlog: lazyPack(newlife, "MedlogApp"),
  diary: lazyPack(newlife, "DiaryApp"),
  emergency: lazyPack(newlife, "EmergencyApp"),
  trashday: lazyPack(newlife, "TrashdayApp"),
  fortune: lazyPack(newfun, "FortuneApp"),
  janken: lazyPack(newfun, "JankenApp"),
  tetris: lazyPack(newgame1, "TetrisApp"),
  sevens: lazyPack(newgame1, "SevensApp"),
  chess: lazyPack(newgame1, "ChessApp"),
  aquarium: lazyPack(newgame1, "AquariumApp"),
  fireworks: lazyPack(newgame1, "FireworksApp"),
  fishing: lazyPack(newgame2, "FishingApp"),
  farming: lazyPack(newgame2, "FarmingApp"),
  decibel: lazyPack(newtool, "DecibelApp"),
  level: lazyPack(newtool, "LevelApp"),
  compass: lazyPack(newtool, "CompassApp"),
  ruler: lazyPack(newtool, "RulerApp"),
  stretch: lazyPack(newhealth, "StretchApp"),
  workoutlog: lazyPack(newhealth, "WorkoutlogApp"),
  sleeplog: lazyPack(newhealth, "SleeplogApp"),
  calog: lazyPack(newhealth, "CalogApp"),
  beatmaker: lazyPack(newmedia, "BeatmakerApp"),
  whitegen: lazyPack(newmedia, "WhitegenApp"),
  slideshow: lazyPack(newmedia, "SlideshowApp"),
  photoframe: lazyPack(newmedia, "PhotoframeApp"),
  mirror: lazyPack(newmedia, "MirrorApp"),
  nightlight: lazyPack(newmedia, "NightlightApp"),
  flashlight: lazyPack(newmedia, "FlashlightApp"),
  magnifier: lazyPack(newmedia, "MagnifierApp"),
  teleprompter: lazyPack(newmedia, "TeleprompterApp"),
  gamebox: lazyPack(consol_game, "GameboxApp"),
  craftcalc: lazyPack(consol_calc, "CraftcalcApp"),
  mathtools: lazyPack(consol_calc, "MathtoolsApp"),
  convbox: lazyPack(consol_calc, "ConvboxApp"),
  learnbox: lazyPack(consol_learn, "LearnboxApp"),
  fortunebox: lazyPack(consol_fun, "FortuneboxApp"),
  funbox: lazyPack(consol_fun, "FunboxApp"),
  healthbox: lazyPack(consol_health, "HealthboxApp"),
  lifebox: lazyPack(consol_life, "LifeboxApp"),
  moneybox: lazyPack(consol_life, "MoneyboxApp"),
  devbox: lazyPack(consol_tools, "DevboxApp"),
  textbox: lazyPack(consol_tools, "TextboxApp"),
  timebox: lazyPack(consol_tools, "TimeboxApp"),
  musicbox: lazyPack(consol_tools, "MusicboxApp"),
  imagebox: lazyPack(consol_tools, "ImageboxApp"),
};

function AppContentInner({ appId }: { appId: string }) {
  // Chromebook mode swaps the Settings app for the ChromeOS
  // Settings (apps/ChromeosSettingsApp) — decided here, once, so
  // every launch path (launcher, shelf, store) agrees.
  const cbMode = useChromebookMode();
  // User-made apps (Dev Studio): rendered from the on-device
  // project store, sandboxed. Checked before everything else —
  // these ids are not in any registry.
  if (appId.startsWith(USERAPP_PREFIX)) {
    return <UserAppRunner projectId={appId.slice(USERAPP_PREFIX.length)} />;
  }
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
            {t("読み込み中…")}</div>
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
    case "android":
      return <AndroidApp />;
    case "scratch":
      return <ScratchApp />;
    case "webproxy":
      return <WebProxyApp />;
    case "oonabe":
      return <OonabeApp />;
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
    case "devstudio":
      return <DevStudioApp />;
    case "musicstudio":
      return <MusicStudioApp />;
    case "files":
      return <FileManagerApp />;
    case "settings":
      return cbMode ? <ChromeosSettingsApp /> : <SettingsApp />;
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
    case "routines":
      return <RoutinesApp />;
    case "music":
      return <MusicApp />;
    case "photos":
      return <PhotosApp />;
    case "paint":
      return <PaintApp />;
    case "camera":
      return <CameraApp />;
    case "keyboardshortcuts":
      return <KeyboardShortcutsApp />;
    case "explore":
      return <ExploreApp />;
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
    case "devconsole":
      return <DevConsoleApp />;
    case "passwordgen":
      return <PasswordGenApp />;
    case "bmi":
      return <BmiApp />;
    case "colortools":
      return <ColorToolsApp />;
    case "texttools":
      return <TextToolsApp />;
    case "feedback":
      return <FeedbackApp />;
    case "support":
      return <SupportApp />;
    case "supporterroom":
      return <SupporterRoomApp />;
    case "rxpanel":
      return <RxPanelApp />;
    case "mediaconvert":
      return <MediaConvertApp />;
    case "pdfworkbench":
      return <PdfWorkbenchApp />;
    case "offlineai":
      return <OfflineAiApp />;
    case "emulator":
      return <EmulatorApp />;
    case "airdrop":
      return <AirdropApp />;
    case "remote":
      return <RemoteApp />;
    case "rss":
      return <RssReaderApp />;
    case "whiteboard":
      return <WhiteboardApp />;
    case "slides":
      return <SlidesApp />;
    case "party":
      return <PartyApp />;
    case "videoeditor":
      return <VideoEditorApp />;
    case "voicechanger":
      return <VoiceFxApp />;
    case "webclipper":
      return <WebClipperApp />;
    case "ebook":
      return <EbookApp />;
    case "model3d":
      return <Model3dApp />;
    case "gadget":
      return <GadgetApp />;
    case "appstudio":
      return <AppStudioApp />;
    case "achievements":
      return <AchievementsApp />;
    case "snip":
      return <SnipApp />;
    case "aiconcierge":
      return <AiConciergeApp />;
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

/**
 * The region a context menu may occupy: the viewport minus the
 * shell's own bars. The bars (taskbar / menu bar / docks) are
 * tagged `data-shell-bar` in Taskbar.tsx and measured live, so
 * the limits follow the active theme, the bar's real height
 * (safe-area insets included) and the browser's zoom level —
 * the first version of MenuBox clamped to the raw viewport and
 * a menu opened near the bottom still slid UNDER the taskbar
 * (external review round 3 #2: it fit the window, but its last
 * items lay across the bar). Bars hugging an edge pull that
 * edge's limit in by their measured size plus a 4px margin.
 */
function shellBarLimits(): { top: number; bottom: number; left: number; right: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let top = 4;
  let bottom = vh - 4;
  let left = 4;
  let right = vw - 4;
  document.querySelectorAll("[data-shell-bar]").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    // Bottom bar / dock: spans (nearly) the full width, or is a
    // centred dock whose top edge a menu must not cross.
    if (r.bottom >= vh - 2 && r.top > vh * 0.4) bottom = Math.min(bottom, r.top - 4);
    // Top bar: full-width strip at the very top.
    if (r.top <= 2 && r.bottom < vh * 0.4 && r.width > vw * 0.4) top = Math.max(top, r.bottom + 4);
    // Left dock (Ubuntu): full-height narrow strip at the left.
    if (r.left <= 2 && r.width < vw * 0.4 && r.height > vh * 0.4) left = Math.max(left, r.right + 4);
    if (r.right >= vw - 2 && r.width < vw * 0.4 && r.height > vh * 0.4) right = Math.min(right, r.left - 4);
  });
  return { top, bottom, left, right };
}

/**
 * Context-menu box that keeps itself on screen (2026-12-16,
 * external review batch 2 #1). The desktop / icon / pinned-site
 * menus used to clamp with guessed heights (580px / 300px /
 * 100px); the real desktop menu is taller than its guess, so
 * right-clicking near the bottom pushed the last items under
 * the taskbar with no way to reach them. This box measures its
 * own rendered size and shifts left/up until it fully fits —
 * inside the bar-free region from shellBarLimits(), so its
 * bottom edge always stops above the taskbar — caps its height
 * at that region (scrolling internally past that), and stays
 * invisible for the one frame before the measurement lands so
 * it never flashes off-screen.
 */
function MenuBox({
  x,
  y,
  className,
  children,
}: {
  x: number;
  y: number;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const lim = shellBarLimits();
    const maxH = Math.max(120, lim.bottom - lim.top);
    // Apply the height cap before measuring so the measured
    // height is the capped one the user will actually see.
    el.style.maxHeight = `${maxH}px`;
    const r = el.getBoundingClientRect();
    setPos({
      left: Math.max(lim.left, Math.min(x, lim.right - r.width)),
      top: Math.max(lim.top, Math.min(y, lim.bottom - r.height)),
      maxH,
    });
  }, [x, y]);
  return (
    <div
      ref={ref}
      role="menu"
      className={className}
      style={{
        left: pos ? pos.left : x,
        top: pos ? pos.top : y,
        maxHeight: pos ? pos.maxH : "calc(100vh - 8px)",
        overflowY: "auto",
        visibility: pos ? "visible" : "hidden",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}

function DesktopInner() {
  const wm = useWindowManager();
  // Latest window list for fire-time duplicate checks (startup
  // apps, Wave 9) without re-running their effect on every change.
  const windowsRef = useRef(wm.windows);
  windowsRef.current = wm.windows;
  // The pending deep-link app, peeked (not consumed) during the
  // first render — before the deep-link effect below takes it —
  // so startup apps (Wave 9) can yield priority to it.
  const deepLinkAppRef = useRef<string | null | undefined>(undefined);
  if (deepLinkAppRef.current === undefined) {
    deepLinkAppRef.current = peekDeepLink()?.app ?? null;
  }
  useAchievementTracker();
  // Usage streaks & stats (2026-12-18, C-3): one record per load.
  useUsageStatsTracker();
  // Routines (2026-12-18, A-1): scheduler + step executor.
  useRoutineEngine();
  const cbMode = useChromebookMode();
  const settings = useOsSettings();
  const wallpaper = wallpaperOf(settings);
  // Wave 12: per-desk wallpaper + wallpaper effects. The active
  // desk's own wallpaper (a preset id on the desk record) wins
  // over the global one; a desk without its own follows the
  // global wallpaper verbatim, custom image included. The blur /
  // dim filter applies to the wallpaper layer only (rendered
  // below), never to icons, windows or widgets.
  const activeDesk = wm.desks.find((d) => d.id === wm.activeDeskId);
  const deskWpId = activeDesk?.wallpaperId;
  const effWallpaper = deskWpId ? wallpaperOf({ ...settings, wallpaperId: deskWpId }) : wallpaper;
  const effWpImage = deskWpId ? undefined : settings.wallpaperImage;
  const effWpId = deskWpId ?? settings.wallpaperId;
  const wpFx = wallpaperFxFilter(settings);
  const { installed } = useInstalledApps();
  const { justInstalled } = useInstallFlow();
  const narrowPhone = useIsNarrowPhone();
  const isMobile = useIsMobile() || narrowPhone;
  const isShort = useIsShortScreen();
  // DiscoverBar (components/DiscoverBar) lifts above the Pro banner
  // below 2xl (bottom 128px, ~36px tall) — the desktop icon grid keeps
  // its last row clear of that strip there (2026-12-30, QA noted the
  // bottom row could sit ~20px from the raised bar at 1366x768).
  const wide2xl = useIsWide2xl();
  const userDefs = useUserAppDefs();
  const supporterUnlocked = useSupporterAppUnlocked();
  const devMode = useDevMode();
  // Only installed apps appear on the desktop (install more in App Store).
  // User-made apps (Dev Studio) join the same grid. Hidden apps
  // (registry HIDDEN_APPS) join ONLY while this device has them
  // unlocked (ad-gate reward) — they are in no public catalogue.
  // Developer mode counts as unlocked and skips the install
  // requirement too (lib/supporterRewards bypass, 2026-12-15).
  const visibleApps = [
    ...APPS.filter((a) => installed.includes(a.id)),
    ...(supporterUnlocked
      ? HIDDEN_APPS.filter((a) => devMode || installed.includes(a.id))
      : []),
    ...userDefs,
  ];

  // Wave 6 initial-desktop curation: a brand-new profile (the
  // dedicated key was seeded on its first run — see
  // lib/settings.resolveInitialDesktopIcons) shows only the
  // curated 12 icons; every other profile (no key) keeps the
  // legacy all-installed-apps desktop untouched. Resolved once
  // per mount; the stored list stays authoritative afterwards.
  const [initialIcons] = useState<string[] | null>(() =>
    resolveInitialDesktopIcons(),
  );
  // Desktop icon sort (Wave 6 context menu "整列"): name order,
  // persisted as a plain localStorage flag.
  const [sortAlpha, setSortAlpha] = useState<boolean>(() => {
    try {
      return localStorage.getItem("webos.desktop.sortAlpha.v1") === "1";
    } catch {
      return false;
    }
  });
  // デスクトップの片付け (Wave 11 W11-12): apps the user hid
  // from the desktop/home surfaces (lib/desktopVisibility).
  // Hiding filters the render list only — positions, folders
  // and the installed set are untouched, so un-hiding restores
  // the exact previous layout.
  const hiddenDesktopApps = useHiddenDesktopApps();
  // ジャンル順の整列 (W11-12): same-genre icons cluster
  // together, name order inside a genre. A plain flag like
  // sortAlpha so the two compose (genre grouping wins the
  // primary key, name order is its tiebreak anyway).
  const [sortGenre, setSortGenre] = useState<boolean>(() => {
    try {
      return localStorage.getItem("webos.desktop.sortGenre.v1") === "1";
    } catch {
      return false;
    }
  });
  const displayApps = (() => {
    let apps = visibleApps;
    if (initialIcons) {
      const rank = new Map(initialIcons.map((id, i) => [id, i] as const));
      apps = visibleApps
        .filter((a) => rank.has(a.id))
        .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    }
    if (hiddenDesktopApps.length > 0) {
      const hidden = new Set(hiddenDesktopApps);
      apps = apps.filter((a) => !hidden.has(a.id));
    }
    if (sortGenre) {
      const rank = new Map(GENRES.map((g, i) => [g.id, i] as const));
      apps = [...apps].sort((a, b) => {
        const diff =
          (rank.get(genreOf(a.id)) ?? 999) - (rank.get(genreOf(b.id)) ?? 999);
        return diff !== 0
          ? diff
          : appTitle(a).localeCompare(appTitle(b), settings.lang);
      });
    } else if (sortAlpha) {
      apps = [...apps].sort((a, b) =>
        appTitle(a).localeCompare(appTitle(b), settings.lang),
      );
    }
    return apps;
  })();

  // One-shot tidy for the background menu: hide every app that
  // has never been launched and is not pinned (settings/store
  // are always kept — see lib/desktopVisibility).
  // (Profiles on the curated initial set already show a small
  // desktop, so the tidy offers nothing there.)
  const tidyCandidates = initialIcons
    ? []
    : pickTidyCandidates(
        visibleApps.map((a) => a.id),
        loadRecents(),
        loadPinnedApps(),
      );
  const runTidyDesktop = () => {
    if (tidyCandidates.length === 0) return;
    hideDesktopApps(tidyCandidates);
    postNotification(
      "settings",
      t("デスクトップを片付けました"),
      t("{count}件のアイコンを隠しました。デスクトップのメニューからいつでも戻せます。", {
        count: tidyCandidates.length,
      }),
    );
  };

  // Desktop icon size (Wave 6 context menu): three steps, applied
  // to both grid flavours below.
  const iconSize = desktopIconSizeOf(settings);
  // Desktop presentation (2026-12-16, owner request): square
  // tiles — icon + name inside a themed face on a strict grid —
  // are the default; "icon" keeps the classic floating look. The
  // tile face colours come from the shell theme tokens
  // (--os-surface / --os-text / --os-border in index.css), so a
  // theme switch re-skins the tiles without touching the layout.
  const tileMode = desktopStyleOf(settings) === "tile";
  const iconPx = tileMode
    ? iconSize === "large"
      ? 48
      : iconSize === "small"
        ? 28
        : 38
    : iconSize === "large"
      ? 56
      : iconSize === "small"
        ? 34
        : 44;
  const cellCls = tileMode
    ? iconSize === "large"
      ? "h-32 w-32"
      : iconSize === "small"
        ? "h-[5.25rem] w-[5.25rem]"
        : "h-[6.5rem] w-[6.5rem]"
    : iconSize === "large"
      ? "h-[7rem] w-28"
      : iconSize === "small"
        ? "h-[5rem] w-20"
        : "h-[6.25rem] w-24";
  const gridRow = tileMode
    ? iconSize === "large"
      ? "8rem"
      : iconSize === "small"
        ? "5.25rem"
        : "6.5rem"
    : iconSize === "large"
      ? "7rem"
      : iconSize === "small"
        ? "5rem"
        : "6.25rem";
  // Tile face shared by the classic (non-PC) grid flavour and the
  // pinned-site renderer: an inline style, because the face colour
  // is a theme token, not a fixed palette colour. Inline styles
  // also win over the classic hover/focus background classes, so
  // the face never flashes a different colour on hover.
  const tileFaceStyle: CSSProperties | undefined = tileMode
    ? {
        backgroundColor: "var(--os-surface)",
        color: "var(--os-text)",
        boxShadow: "inset 0 0 0 1px var(--os-border)",
      }
    : undefined;
  const tileLabelCls = tileMode
    ? "line-clamp-2 w-full text-center text-[11px] font-medium leading-tight"
    : "line-clamp-2 w-full text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]";

  // Tablet home folders (2026-12-08): the iPadOS / Android Tablet
  // home grids below render through the same folder store the phone
  // shell uses (components/homeFolders). Long-press (or right-click)
  // an icon for the folder menu — the phone shell's interaction.
  const homeFolders = useHomeFolders(displayApps);
  const homeLp = useLongPress();
  const [homeSheet, setHomeSheet] = useState<HomeSheet | null>(null);
  // Drag-reorder for the tablet home grids (2026-12-13, owner
  // request — all themes): drag an icon and the rest slide over;
  // dropping an app on a folder files it in. The order persists in
  // the same home-folders store. Engaging a drag cancels the
  // long-press tracker so the two never fire together.
  const homeFoldersRef = useRef(homeFolders);
  homeFoldersRef.current = homeFolders;
  const homeDrag = useHomeDrag({
    enabled: true,
    order: () =>
      homeFoldersRef.current.items.map((i) =>
        i.kind === "folder" ? `folder:${i.folder.id}` : `app:${i.app.id}`,
      ),
    onReorder: (next) => homeFoldersRef.current.setOrder(next),
    onDropOnFolder: (appId, folderId) =>
      homeFoldersRef.current.moveAppToFolder(appId, folderId),
    onDragStart: () => homeLp.cancel(),
  });

  // Pinned sites (Wave 3): sites pinned from the Browser app's ⋮
  // menu (lib/pinnedSites). They render as extra icons at the end
  // of the desktop grid and open through lib/browserIntent.
  const [pinnedSites, setPinnedSites] = useState<PinnedSite[]>(() =>
    loadPinnedSites(),
  );
  useEffect(() => subscribePinnedSites(setPinnedSites), []);
  const [pinMenu, setPinMenu] = useState<{
    site: PinnedSite;
    x: number;
    y: number;
  } | null>(null);

  // Wave 6 desktop context menu (right-click on empty desktop).
  const [deskMenu, setDeskMenu] = useState<{ x: number; y: number } | null>(
    null,
  );

  // Publish the shell theme to <html> so the Wave 6 colour tokens
  // (index.css, [data-os-theme]) follow it. Dark chrome is assumed
  // over every wallpaper except the light "pastel" preset (and a
  // custom image, which keeps whatever came before).
  const themeForTokens = shellThemeOf(settings);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.osTheme = themeForTokens;
    if (!settings.wallpaperImage) {
      el.dataset.osDark = settings.wallpaperId === "pastel" ? "0" : "1";
    }
  }, [themeForTokens, settings.wallpaperId, settings.wallpaperImage]);

  // Wave 6 theme-default wallpaper linkage: while the user has
  // never picked a wallpaper themselves, a theme switch re-points
  // the wallpaper at the new theme's default. The link state (see
  // lib/settings) records the last linkage-applied signature; any
  // divergence is a manual pick and disables the linkage for that
  // wallpaper. Runs on theme changes only (guarded by lastTheme).
  const linkThemeRef = useRef<ShellTheme | null>(null);
  useEffect(() => {
    const themeNow = shellThemeOf(settings);
    if (linkThemeRef.current === themeNow) return;
    linkThemeRef.current = themeNow;
    const target = themeDefaultWallpaperId(themeNow);
    const sig = wallpaperSignature(settings);
    // Landing exactly on the theme default (e.g. a theme picker
    // applied it together with the theme) counts as linked.
    if (!settings.wallpaperImage && settings.wallpaperId === target) {
      saveWallpaperLinkState({ sig, customized: false });
      return;
    }
    const link = loadWallpaperLinkState();
    if (!link) {
      if (wallpaperLooksCustomized(settings, themeNow)) {
        saveWallpaperLinkState({ sig, customized: true });
        return;
      }
      // Never customized: fall through and apply the default.
    } else if (link.customized || link.sig !== sig) {
      // A stored divergence from the last applied signature is a
      // manual pick: latch customized and stay hands-off.
      saveWallpaperLinkState({ sig, customized: true });
      return;
    }
    if (settings.wallpaperId !== target || settings.wallpaperImage) {
      updateSettings({ wallpaperId: target });
      saveWallpaperLinkState({
        sig: wallpaperSignature({ ...settings, wallpaperId: target, wallpaperImage: undefined }),
        customized: false,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.shellTheme]);

  // Mission Control / Task View hotkey (Wave 6): F3 toggles the
  // all-windows overview in every theme, like macOS F3 / Win+Tab.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F3") return;
      e.preventDefault();
      toggleWindowOverview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ensureBrowserWindow = () => {
    const browser = appById("browser");
    if (!browser) return;
    const existing = wm.windows.find((w) => w.appId === "browser");
    if (existing) wm.taskbarActivate(existing.id);
    else wm.openWindow(browser.id, appTitle(browser), browser.icon);
  };
  const openPinnedSite = (site: PinnedSite) => {
    requestBrowserOpen(site.url);
    ensureBrowserWindow();
  };
  // Any requestBrowserOpen caller (Amazon / Bluesky external links,
  // Spotlight, pinned icons) expects the browser window to come to
  // the front even when the Browser app was not mounted yet — the
  // pending URL is then consumed by BrowserMain on mount.
  useEffect(() => {
    const onRequest = () => ensureBrowserWindow();
    window.addEventListener(BROWSER_OPEN_URL_EVENT, onRequest);
    return () => window.removeEventListener(BROWSER_OPEN_URL_EVENT, onRequest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wm]);

  // Deep link app (Wave 7, lib/deepLink): the desktop only mounts
  // after OOBE and the first unlock, so consuming the pending
  // ?app= here is exactly "open it once the user is in". Unknown
  // ids are ignored; the value is taken (cleared) either way, so
  // it can never re-open on a later mount. Slight delay so the
  // open lands after the desktop's first paint, like the mode
  // preset hand-off in the window manager.
  useEffect(() => {
    const appId = takeDeepLinkApp();
    if (!appId) return;
    let def = APPS.find((a) => a.id === appId);
    if (!def) {
      // Hidden apps resolve only while effectively unlocked
      // (ad-gate reward, or developer mode — 2026-12-15).
      const hidden = HIDDEN_APPS.find((a) => a.id === appId);
      if (hidden && isSupporterAppUnlocked(loadSupporterState())) def = hidden;
    }
    if (!def) return;
    const timer = window.setTimeout(() => {
      wm.openWindow(def.id, appTitle(def), def.icon);
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Shared mini app URL (#wosmini=...): stash the decoded payload and
  // open ミニアプリ工房, which imports and selects it (AppStudioApp).
  useEffect(() => {
    if (!hashHasMiniAppPayload(window.location.hash)) return;
    const payload = miniAppPayloadFromHash(window.location.hash);
    clearMiniAppHash();
    if (!payload) return;
    stashPendingMiniApp(payload);
    const studio = appById("appstudio");
    if (!studio) return;
    const timer = window.setTimeout(() => {
      wm.openWindow(studio.id, appTitle(studio), studio.icon);
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // OS action bus host (2026-12-28, lib/osActions): AI apps and quick
  // commands send typed actions; the shell resolves and executes them.
  useEffect(() => {
    const openById = (id: string): boolean => {
      const def: AppDef | undefined =
        APPS.find((a) => a.id === id) ??
        userDefs.find((a) => a.id === id) ??
        (devMode ? HIDDEN_APPS.find((a) => a.id === id) : undefined);
      if (!def) return false;
      const existing = wm.windows.find((w) => w.appId === def.id);
      if (existing) wm.taskbarActivate(existing.id);
      else wm.openWindow(def.id, appTitle(def), def.icon);
      return true;
    };
    const onAction = (e: Event) => {
      const a = (e as CustomEvent<OsAction>).detail;
      if (!a || typeof a !== "object") return;
      if (a.type === "open-app") {
        openById(a.appId);
      } else if (a.type === "open-app-name") {
        const q = a.name.trim().toLowerCase().replace(/\s+/g, "");
        if (!q) return;
        const pool = [...APPS, ...userDefs, ...(devMode ? HIDDEN_APPS : [])];
        const hit =
          pool.find((x) => x.id.toLowerCase() === q) ??
          pool.find((x) => appTitle(x).toLowerCase().replace(/\s+/g, "") === q) ??
          pool.find((x) => appTitle(x).toLowerCase().replace(/\s+/g, "").includes(q)) ??
          pool.find((x) => q.includes(appTitle(x).toLowerCase().replace(/\s+/g, "")));
        if (hit) openById(hit.id);
        else
          postNotification(
            "Web OS",
            t("アプリが見つかりません"),
            t("「{name}」というアプリは見つかりませんでした", { name: a.name }),
          );
      } else if (a.type === "open-url") {
        if (/^https?:\/\//i.test(a.url)) {
          requestBrowserOpen(a.url);
          ensureBrowserWindow();
        }
      } else if (a.type === "skin") {
        const skin = findOsSkin(a.skin);
        if (skin) applyOsSkin(skin.id);
      } else if (a.type === "theme") {
        const q = a.theme.trim().toLowerCase();
        const hit = SHELL_THEMES.find(
          (th) =>
            th.id === q ||
            th.name.toLowerCase() === q ||
            th.name.toLowerCase().replace(/\s+/g, "") === q.replace(/\s+/g, "") ||
            th.name.toLowerCase().includes(q),
        );
        if (hit) setShellTheme(hit.id);
        else {
          const skin = findOsSkin(a.theme);
          if (skin) applyOsSkin(skin.id);
        }
      } else if (a.type === "wallpaper") {
        const q = a.wallpaperId.trim().toLowerCase();
        const all = [...WALLPAPERS, ...EXCLUSIVE_WALLPAPERS, ...SHARE_WALLPAPERS];
        const hit =
          all.find((w) => w.id.toLowerCase() === q) ??
          all.find((w) => w.name.toLowerCase().includes(q));
        if (hit) {
          updateSettings({ wallpaperId: hit.id });
          saveWallpaperLinkState({ sig: wallpaperSignature(getSettings()), customized: true });
        } else {
          const live = LIVE_WALLPAPERS.find((w) => w.id === q || w.name.toLowerCase().includes(q));
          if (live) updateSettings({ wallpaperId: live.id });
        }
      } else if (a.type === "sound") {
        setSfxEnabled(a.on);
      } else if (a.type === "note") {
        shareToNotepad({ title: a.title || t("AIメモ"), text: a.text });
      }
    };
    window.addEventListener(OS_ACTION_EVENT, onAction);
    return () => window.removeEventListener(OS_ACTION_EVENT, onAction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wm, userDefs, devMode]);

  // 復元ポイント (Wave 11): the desktop mounts only after
  // OOBE / unlock, which is exactly "once the user is in" — the
  // right moment for the once-a-day automatic point. The helper
  // is a quiet no-op for guests and repeat days.
  useEffect(() => {
    void maybeAutoRestorePoint();
    // B-3: the weekly point rides the same mount point; it is a
    // quiet no-op unless the user switched it on in Settings.
    void maybeWeeklyRestorePoint();
  }, []);

  // Dev Studio share link (Wave 8, lib/devShare): a `#wosapp=`
  // hash carries a shared app. The desktop only mounts after
  // OOBE / unlock, so opening the studio here is exactly "once
  // the user is in"; the studio itself decodes the hash, asks
  // for confirmation and clears it. Not installed → nothing.
  useEffect(() => {
    if (!hashHasSharePayload(window.location.hash)) return;
    const def = APPS.find((a) => a.id === "devstudio");
    if (!def || !installed.includes(def.id)) return;
    const timer = window.setTimeout(() => {
      wm.openWindow(def.id, appTitle(def), def.icon);
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open-app requests (Wave 8, lib/openWith / lib/share): apps ask
  // the shell to raise or open a window by id — file association
  // ("open this VFS file in its app") and the share sheet's
  // "send to Notepad" both ride this. Unknown ids are ignored.
  useEffect(() => {
    const onOpenApp = (e: Event) => {
      const appId = (e as CustomEvent<{ appId?: string }>).detail?.appId;
      if (!appId) return;
      const def = APPS.find((a) => a.id === appId) ?? userDefs.find((a) => a.id === appId);
      if (!def) return;
      const existing = wm.windows.find((w) => w.appId === def.id);
      if (existing) wm.taskbarActivate(existing.id);
      else wm.openWindow(def.id, appTitle(def), def.icon);
    };
    window.addEventListener(OPEN_APP_EVENT, onOpenApp);
    return () => window.removeEventListener(OPEN_APP_EVENT, onOpenApp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wm, userDefs]);

  // Host-OS file drop on the desktop (Wave 8, lib/desktopDrop):
  // files dropped on empty desktop space are saved into the VFS
  // desktop folder. Drops that land on a window (a <section>)
  // belong to that app and are left alone.
  const [deskDropOver, setDeskDropOver] = useState(false);

  // Workspace session restore (Wave 8, lib/sessionRestore): the
  // desktop only mounts after OOBE and the first unlock, so
  // restoring here is exactly "after setup / unlock". Saved
  // entries whose app no longer exists in the registry are
  // dropped; a broken save was already filtered to an empty list
  // by the loader, which simply means a plain boot. Guest
  // sessions neither restore nor save (their namespace is wiped
  // on exit anyway), and the Settings switch turns both off.
  const sessionRestoreOn = restoreWindowsOf(settings) && !isGuestSession();
  const sessionRestoredRef = useRef(false);
  useEffect(() => {
    if (sessionRestoredRef.current) return;
    sessionRestoredRef.current = true;
    if (!sessionRestoreOn) return;
    const saved = loadSavedWindows().filter((w) => APPS.some((a) => a.id === w.appId));
    if (saved.length > 0) wm.restoreWindows(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Startup apps (Wave 9, lib/startupApps): open the user's
  // chosen apps shortly after the desktop appears, staggered so
  // the boot does not open everything at once. Priority: the
  // deep link (?app=, handled above at ~450 ms) and the workspace
  // session restore (above) win — a startup app that either of
  // them opened, or that the user opened in the meantime, is
  // never opened twice (checked again at fire time). Guest
  // sessions neither save nor launch startup apps. Ids that are
  // not in the registry are ignored.
  const startupDoneRef = useRef(false);
  useEffect(() => {
    if (startupDoneRef.current) return;
    startupDoneRef.current = true;
    if (isGuestSession()) return;
    const skip = new Set<string>();
    if (deepLinkAppRef.current) skip.add(deepLinkAppRef.current);
    if (sessionRestoreOn) {
      for (const w of loadSavedWindows()) skip.add(w.appId);
    }
    const defs = loadStartupApps()
      .filter((id) => !skip.has(id))
      .map((id) => APPS.find((a) => a.id === id))
      .filter((d): d is NonNullable<typeof d> => !!d);
    const timers = defs.map((def, i) =>
      window.setTimeout(
        () => {
          if (windowsRef.current.some((w) => w.appId === def.id && !w.closing)) return;
          wm.openWindow(def.id, appTitle(def), def.icon);
        },
        STARTUP_DELAY_MS + i * STARTUP_STAGGER_MS,
      ),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save the layout on every window change, debounced so drag /
  // resize streams collapse into one write. The mount-time empty
  // list is not written before the restore above has had its
  // chance (the restore runs first in effect order and its state
  // update re-runs this effect with the restored list).
  useEffect(() => {
    if (!sessionRestoredRef.current || !sessionRestoreOn) return;
    const timer = window.setTimeout(() => {
      saveWindows(
        wm.windows
          .filter((w) => !w.closing)
          .map((w) => ({
            appId: w.appId,
            title: w.title,
            icon: w.icon,
            x: w.x,
            y: w.y,
            width: w.width,
            height: w.height,
            z: w.z,
            minimized: w.minimized,
            maximized: w.maximized,
            prevRect: w.prevRect,
            snapPrev: w.snapPrev,
            deskId: w.deskId,
            pinned: w.pinned,
            opacity: w.opacity,
          })),
      );
    }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wm.windows, sessionRestoreOn]);

  const renderPinnedSite = (site: PinnedSite, tablet: boolean) => (
    <button
      key={`site:${site.id}`}
      style={!tablet ? tileFaceStyle : undefined}
      className={`flex flex-col items-center justify-start gap-1 px-2 py-2 text-slate-100 transition-transform duration-150 hover:scale-105 hover:bg-white/10 focus:bg-white/15 ${
        tileMode && !tablet ? "rounded-2xl backdrop-blur-md" : "rounded-xl"
      } ${
        tablet
          ? "h-[6.5rem] w-24"
          : isMobile
            ? "h-[6.5rem] w-full"
            : tileMode
              ? cellCls
              : "h-[6.25rem] w-24"
      }`}
      onDoubleClick={() => {
        if (theme === "ios") return;
        openPinnedSite(site);
      }}
      onClick={(e) => {
        if (
          e.detail === 1 &&
          (theme === "ios" || matchMedia("(pointer: coarse)").matches)
        ) {
          openPinnedSite(site);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openPinnedSite(site);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        setPinMenu({ site, x: e.clientX, y: e.clientY });
      }}
      title={site.title}
    >
      <span className="relative flex h-11 w-11 items-center justify-center rounded-[10px] bg-white/90 text-base font-bold text-slate-700 shadow ring-1 ring-black/10">
        {site.title.trim().charAt(0) || <LucideGlyph name="link" size={16} color="#475569" />}
        {site.favicon && (
          <img
            src={site.favicon}
            alt=""
            className="absolute inset-0 m-auto h-6 w-6"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        )}
      </span>
      <span className={tablet ? "line-clamp-2 w-full text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]" : tileLabelCls}>
        {site.title}
      </span>
    </button>
  );

  // Phone-width viewports always get the smartphone shell, even when the
  // persisted shellMode is still "desktop" (the default): a phone must
  // never be greeted by PC-style floating windows. The phone shell's
  // "デスクトップ" button opts back into the desktop shell for this
  // session only; a reload (or re-picking a shell mode in Settings)
  // returns to the phone shell.
  const theme = shellThemeOf(settings);
  // Theme analytics (2026-12-30): report the active shell theme with
  // every /activity batch + GA4 event, and count it in the local
  // aggregate (theme change also fires trackThemeChange in settings).
  useEffect(() => {
    setActivityTheme(theme);
  }, [theme]);
  /** iOS (iPadOS) / iPhone / Android themes: the theme itself is a mobile shell. */
  const mobileTheme = theme === "ios" || theme === "iphone" || theme === "android" || theme === "androidtab";
  const [sessionDesktop, setSessionDesktop] = useState(false);
  useEffect(() => {
    setSessionDesktop(false);
  }, [settings.shellMode, theme]);
  const phoneActive = !sessionDesktop && (settings.shellMode === "phone" || isMobile);
  // A mobile theme presents the phone-style shell (skinned per OS)
  // at any width, until the user ducks into the windowed shell for
  // this session via the shell's "デスクトップ" escape.
  // iPadOS exception (2026-12-02, owner instruction): the iPadOS
  // theme is a TABLET desktop design, so at desktop widths it uses
  // the windowed shell with iPad styling (status bar + Dock + home
  // grid, see Taskbar / WindowFrame) instead of the phone shell.
  // Phone widths still get the phone shell via phoneActive, and
  // Android keeps the phone shell at every width. Android Tablet
  // (2026-12-03) takes the iPadOS split: the windowed shell at
  // desktop widths (bottom taskbar + wide home grid, see Taskbar /
  // WindowFrame), the Android phone shell at phone widths.
  const themeShellActive =
    mobileTheme && theme !== "ios" && theme !== "androidtab" && !phoneActive && !sessionDesktop;

  /* ================= Wave 9: desktop trash can, VFS file icons,
     free placement & rubber-band multi-selection =================
     PC windowed shells only (pcDesktop): the phone shell, the
     tablet home grids (iPadOS / Android Tablet) and ChromeOS (no
     desktop icons at all) keep their existing behaviour. */
  const pcDesktop =
    !isMobile && !isShort && !mobileTheme && theme !== "chromeos";
  // Tile cells are square (the tile face fills the cell; the grid
  // gap is the breathing room between tiles). Classic cells keep
  // the pre-tile geometry exactly.
  const cellW = tileMode
    ? iconSize === "large"
      ? 128
      : iconSize === "small"
        ? 84
        : 104
    : iconSize === "large"
      ? 112
      : iconSize === "small"
        ? 80
        : 96;
  const cellH = tileMode
    ? cellW
    : iconSize === "large"
      ? 112
      : iconSize === "small"
        ? 80
        : 100;

  // Widget clearance for the tile grid (2026-12-16): the
  // default-visible widget cards sit in fixed columns — calendar
  // / todo on the left, the clock on the right (CARD_W 264 +
  // margins ≈ 280px). In tile mode the grid starts clear of
  // those columns while the cards are shown, so a first-run
  // desktop is a tidy tile field instead of tiles sliding under
  // the widgets. Hiding the cards (or the whole widget layer)
  // hands the space back. Classic icon mode keeps its historic
  // geometry untouched (both reserves are 0 there).
  const hiddenWidgetIds = settings.desktopWidgetHidden ?? [];
  const widgetCardShown = (id: string) =>
    settings.desktopWidgets && !hiddenWidgetIds.includes(id);
  const reserveL =
    tileMode && (widgetCardShown("calendar") || widgetCardShown("todo"))
      ? 280
      : 0;
  const reserveR = tileMode && widgetCardShown("clock") ? 280 : 0;

  // VFS files in the desktop folder render as real desktop icons
  // (Wave 7's drop-save and the file apps write there; until now
  // nothing showed them on the desktop itself).
  const desktopFolderName = t("デスクトップ");
  const [deskFiles, setDeskFiles] = useState<VFile[]>([]);
  const reloadDeskFiles = useCallback(async () => {
    try {
      const list = await vfsList();
      setDeskFiles(list.filter((f) => f.folder === desktopFolderName));
    } catch {
      /* keep whatever is on screen */
    }
  }, [desktopFolderName]);
  const [trashCount, setTrashCount] = useState(0);
  const reloadTrashCount = useCallback(async () => {
    try {
      setTrashCount(await desktopTrashCount());
    } catch {
      /* keep the last known count */
    }
  }, []);
  useEffect(() => {
    void reloadDeskFiles();
    void reloadTrashCount();
  }, [reloadDeskFiles, reloadTrashCount]);
  // Vault lock / unlock changes what file icons can show and do.
  useEffect(
    () =>
      subscribeVault(() => {
        void reloadDeskFiles();
        void reloadTrashCount();
      }),
    [reloadDeskFiles, reloadTrashCount],
  );
  // Trash moves / restores (from any app) refresh both the file
  // icons and the trash can's empty / full state.
  useEffect(() => {
    const fn = () => {
      void reloadDeskFiles();
      void reloadTrashCount();
    };
    window.addEventListener("webos-trash-changed", fn);
    return () => window.removeEventListener("webos-trash-changed", fn);
  }, [reloadDeskFiles, reloadTrashCount]);

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const selectedSet = new Set(selectedKeys);
  const selectedKeysRef = useRef<string[]>([]);
  selectedKeysRef.current = selectedKeys;
  const [autoArrange, setAutoArrangeState] = useState<boolean>(() =>
    loadAutoArrange(),
  );
  const setAutoArrange = (on: boolean) => {
    setAutoArrangeState(on);
    saveAutoArrange(on);
  };
  const [iconPos, setIconPos] = useState<IconPosMap>(() => loadIconPositions());
  const iconPosRef = useRef<IconPosMap>(iconPos);
  const [band, setBand] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const [dragChip, setDragChip] = useState<{
    x: number;
    y: number;
    label: string;
  } | null>(null);
  const [trashOver, setTrashOver] = useState(false);
  const [iconMenu, setIconMenu] = useState<{
    x: number;
    y: number;
    keys: string[];
  } | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  // Escape closes any open desktop context menu (2026-12-16,
  // external review batch 2 #1: the menus previously closed
  // only on an outside click).
  const anyMenuOpen = !!(deskMenu || iconMenu || pinMenu);
  useEffect(() => {
    if (!anyMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDeskMenu(null);
      setIconMenu(null);
      setPinMenu(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [anyMenuOpen]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [rootSize, setRootSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const update = () => {
      const el = rootRef.current;
      if (el) setRootSize({ w: el.clientWidth, h: el.clientHeight });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // Pile repair (2026-12-14 feedback "デスクトップが壊滅的"):
  // if stored free positions have collapsed onto each other,
  // spread the overlapping icons back onto free grid slots and
  // persist the repair, so the desktop heals itself on load
  // instead of staying a stack of unreadable icons. Skipped
  // while an icon drag is in flight (the drag writes positions
  // continuously and must not be fought), and a no-op when
  // nothing overlaps (deoverlap returns the same reference).
  useEffect(() => {
    if (!pcDesktop || autoArrange) return;
    // Tile mode has no free items at all (grid-only), so there
    // is nothing to repair — and the repair must never WRITE
    // free positions while tiles are showing.
    if (tileMode) return;
    if (rootSize.w <= 0 || rootSize.h <= 0) return;
    if (dragRef.current) return;
    // Grid-flow icons are obstacles too: a free icon dropped on
    // a grid icon's cell renders as the same unreadable pile
    // (2026-12-14 follow-up screenshot: pairs down the left
    // column and over the middle grid icons survived the first
    // repair, which only compared free icons with each other).
    // Measure the grid items' real positions — theme-agnostic,
    // unlike recomputing each theme's flow geometry by hand.
    const blocked: { x: number; y: number }[] = [];
    const root = rootRef.current;
    if (root) {
      const rootRect = root.getBoundingClientRect();
      root
        .querySelectorAll("[data-desk-grid] [data-icon-key]")
        .forEach((el) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          blocked.push({ x: r.left - rootRect.left, y: r.top - rootRect.top });
        });
      // Tile mode: visible widget cards are obstacles too,
      // expanded into a lattice of cell points covering each
      // card, so a repaired free tile never lands under a widget
      // (the widget layer itself only de-overlaps its own cards).
      if (tileMode) {
        root.querySelectorAll("section[data-widget-id]").forEach((el) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          const wx = r.left - rootRect.left;
          const wy = r.top - rootRect.top;
          for (let gx = wx - cellW + 4; gx < wx + r.width; gx += cellW) {
            for (let gy = wy - cellH + 4; gy < wy + r.height; gy += cellH) {
              blocked.push({ x: gx, y: gy });
            }
          }
        });
      }
    }
    const fixed = deoverlapIconPositions(
      iconPosRef.current,
      rootSize.w,
      Math.max(0, rootSize.h - deskBarReserve),
      cellW,
      cellH,
      blocked,
    );
    if (fixed !== iconPosRef.current) {
      iconPosRef.current = fixed;
      setIconPos(fixed);
      saveIconPositions(fixed);
    }
  }, [pcDesktop, autoArrange, rootSize, iconPos, cellW, cellH, tileMode]);

  type DeskItem =
    | { key: "trash"; kind: "trash" }
    | { key: string; kind: "app"; app: AppDef }
    | { key: string; kind: "file"; file: VFile }
    | { key: string; kind: "site"; site: PinnedSite };
  const deskItems: DeskItem[] = pcDesktop
    ? [
        { key: "trash", kind: "trash" },
        ...displayApps.map(
          (app): DeskItem => ({ key: `app:${app.id}`, kind: "app", app }),
        ),
        ...deskFiles.map(
          (file): DeskItem => ({ key: `file:${file.id}`, kind: "file", file }),
        ),
        ...pinnedSites.map(
          (site): DeskItem => ({ key: `site:${site.id}`, kind: "site", site }),
        ),
      ]
    : [];
  const deskItemsRef = useRef<DeskItem[]>([]);
  deskItemsRef.current = deskItems;
  // Tile order (2026-12-17): in tile mode the tiles live ONLY in
  // the grid. Dragging a tile reorders the sequence (drop on an
  // occupied cell swaps, drop past the end inserts) — the order
  // persists as a plain key list. Stored free positions are
  // never read or written in tile mode, so a tile can never sit
  // on top of another tile; classic icon mode keeps its pixel
  // free placement and its saved positions untouched.
  const [tileOrder, setTileOrderState] = useState<string[]>(() => {
    try {
      const p = JSON.parse(
        localStorage.getItem("webos.desktopTiles.order.v1") ?? "[]",
      ) as string[];
      return Array.isArray(p) ? p.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const tileOrderRef = useRef<string[]>(tileOrder);
  tileOrderRef.current = tileOrder;
  const setTileOrder = (next: string[]) => {
    tileOrderRef.current = next;
    setTileOrderState(next);
    try {
      localStorage.setItem("webos.desktopTiles.order.v1", JSON.stringify(next));
    } catch {
      /* storage unavailable: order lasts for the session only */
    }
  };
  const tileReorderOk = tileMode && !autoArrange && !sortAlpha && !sortGenre;

  // Free placement is per-icon: an icon with a stored position
  // leaves the grid flow and renders at that position; every other
  // icon keeps the theme's grid flow untouched. Auto-arrange ON
  // ignores stored positions entirely (they are kept, not erased).
  // Tile mode: EVERY item is a grid item (see tile order above).
  const gridItems = ((): DeskItem[] => {
    const base =
      autoArrange || tileMode
        ? deskItems
        : deskItems.filter((i) => !iconPos[i.key]);
    if (tileReorderOk && tileOrder.length > 0) {
      const rank = new Map(tileOrder.map((k, i) => [k, i] as const));
      return [...base].sort(
        (a, b) =>
          (rank.get(a.key) ?? Number.MAX_SAFE_INTEGER) -
          (rank.get(b.key) ?? Number.MAX_SAFE_INTEGER),
      );
    }
    return base;
  })();
  const gridItemsRef = useRef<DeskItem[]>([]);
  gridItemsRef.current = gridItems;
  const freeItems =
    autoArrange || tileMode
      ? []
      : deskItems.filter((i) => !!iconPos[i.key]);

  // Tile fit (2026-12-16, external review #2): at the fixed
  // 104px the tile field overflowed the desktop — the grid
  // scrolled and the bottom apps spilled out of view. In tile
  // mode the cell now shrinks (down to a 64px floor) until every
  // grid item fits inside the desktop area between the widget
  // reserves, and the row count is pinned explicitly instead of
  // auto-fill against an indefinite height. Classic icon mode
  // keeps its historic geometry (cell = base, rows = 0 = unused).
  // DiscoverBar (bottom strip): 104px from the bottom edge from 2xl
  // up (theme bar + the strip) and 176px below 2xl, where the strip
  // lifts above the Pro banner — the desktop icon field keeps clear
  // of it on every theme (2026-12-30 UI pass).
  const deskBarReserve = wide2xl ? 104 : 176;
  const tileFit = (() => {
    const base = cellW;
    if (!tileMode || !pcDesktop || rootSize.w <= 0 || rootSize.h <= 0) {
      return { cell: base, rows: 0, icon: iconPx, overflow: false };
    }
    const gap = 8;
    const topReserve = theme === "macos" ? 36 : theme === "ubuntu" ? 40 : 8;
    const bottomReserve = theme === "macos" ? (wide2xl ? 140 : 176) : deskBarReserve; 
    const availW = Math.max(0, rootSize.w - 16 - reserveL - reserveR);
    const availH = Math.max(0, rootSize.h - topReserve - bottomReserve);
    const count = Math.max(1, gridItems.length);
    const fits = (c: number) => {
      const rows = Math.max(1, Math.floor((availH + gap) / (c + gap)));
      const cols = Math.ceil(count / rows);
      return cols * (c + gap) - gap <= availW;
    };
    let cell = base;
    while (cell > 64 && !fits(cell)) cell -= 4;
    const rows = Math.max(1, Math.floor((availH + gap) / (cell + gap)));
    return {
      cell,
      rows,
      icon: Math.max(20, Math.round((iconPx * cell) / base)),
      // Even at the 64px floor the field cannot hold everything
      // (huge catalogue, tiny window): the grid container scrolls
      // instead of spilling tiles over each other.
      overflow: !fits(cell),
    };
  })();

  // Selection never outlives its icons (a file trashed from
  // another app, an uninstalled app…): stale keys are pruned so
  // bulk ops only ever act on what is actually on the desktop.
  useEffect(() => {
    setSelectedKeys((prev) => {
      if (prev.length === 0) return prev;
      const valid = new Set(deskItems.map((i) => i.key));
      const next = prev.filter((k) => valid.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [deskItems]);

  const dragCtxRef = useRef({
    autoArrange,
    w: 0,
    h: 0,
    cellW,
    cellH,
    tile: false,
    tileCell: 0,
    tileRows: 0,
    tileReorderOk: false,
  });
  dragCtxRef.current = {
    autoArrange,
    w: rootSize.w,
    // Keep free icons clear of the bottom bar + DiscoverBar, like
    // the grid's maxHeight does; the clamp still keeps them on screen.
    h: Math.max(0, rootSize.h - deskBarReserve),
    cellW,
    cellH,
    tile: tileMode,
    tileCell: tileFit.cell,
    tileRows: tileFit.rows,
    tileReorderOk,
  };
  // Tile drag: the grid cell currently under the pointer (index
  // into the tile sequence), highlighted while dragging.
  const dropIndexRef = useRef<number | null>(null);
  const [dropCell, setDropCell] = useState<number | null>(null);
  const actionsRef = useRef({ reloadDeskFiles, reloadTrashCount });
  actionsRef.current = { reloadDeskFiles, reloadTrashCount };

  const lastOpenRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const openDeskItem = (item: DeskItem) => {
    // Rapid-repeat guard (2026-12-16): in tile mode a single
    // click opens (see renderDeskItem), so a double click would
    // otherwise fire the open twice and stack duplicate windows.
    const nowMs = Date.now();
    if (
      lastOpenRef.current.key === item.key &&
      nowMs - lastOpenRef.current.at < 450
    ) {
      return;
    }
    lastOpenRef.current = { key: item.key, at: nowMs };
    if (item.kind === "trash") requestOpenApp("trash");
    else if (item.kind === "app")
      wm.openWindow(item.app.id, appTitle(item.app), item.app.icon);
    else if (item.kind === "file") void openVfsFile(item.file.id);
    else openPinnedSite(item.site);
  };
  const openDeskKeys = (keys: string[]) => {
    const byKey = new Map(deskItemsRef.current.map((i) => [i.key, i] as const));
    for (const k of keys) {
      const item = byKey.get(k);
      if (item) openDeskItem(item);
    }
  };
  const openDeskKeysRef = useRef(openDeskKeys);
  openDeskKeysRef.current = openDeskKeys;
  const deskLabelOf = (item: DeskItem): string =>
    item.kind === "trash"
      ? t("ゴミ箱")
      : item.kind === "app"
        ? appTitle(item.app)
        : item.kind === "file"
          ? item.file.name
          : item.site.title;
  const trashDeskKeys = (keys: string[]) => {
    const fileIds = keys
      .filter((k) => k.startsWith("file:"))
      .map((k) => k.slice("file:".length));
    if (fileIds.length === 0) return;
    void moveFilesToTrash(fileIds).then(() => {
      reloadDeskFiles();
      reloadTrashCount();
      setSelectedKeys([]);
    });
  };

  interface DeskDrag {
    keys: string[];
    startX: number;
    startY: number;
    moved: boolean;
    overTrash: boolean;
    /** Position the drag starts from per key (stored free position,
     *  or the icon's current rendered spot for grid-flow icons). */
    base: Map<string, IconPos>;
    /** Stored free position before this drag (null = grid flow). */
    stored: Map<string, IconPos | null>;
    label: string;
  }
  const dragRef = useRef<DeskDrag | null>(null);
  const bandRef = useRef<{ startX: number; startY: number; base: string[] } | null>(
    null,
  );
  const suppressClickRef = useRef(0);

  const onDragMoveCb = useCallback((e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    const tr = rootRef.current
      ?.querySelector('[data-icon-key="trash"]')
      ?.getBoundingClientRect();
    d.overTrash =
      !!tr &&
      e.clientX >= tr.left &&
      e.clientX <= tr.right &&
      e.clientY >= tr.top &&
      e.clientY <= tr.bottom;
    setTrashOver(d.overTrash);
    setDragChip({ x: e.clientX, y: e.clientY, label: d.label });
    const ctx = dragCtxRef.current;
    if (ctx.tile) {
      // Tile mode: no free positions are written, ever. The
      // pointer is quantised to grid cells and the target cell
      // is highlighted; the reorder itself happens on drop.
      const gridEl = rootRef.current?.querySelector("[data-desk-grid]");
      if (gridEl && ctx.tileCell > 0 && ctx.tileRows > 0) {
        const gr = gridEl.getBoundingClientRect();
        const gap = 8;
        const px = e.clientX - gr.left + gridEl.scrollLeft;
        const py = e.clientY - gr.top + gridEl.scrollTop;
        const col = Math.max(0, Math.floor(px / (ctx.tileCell + gap)));
        const row = Math.min(
          ctx.tileRows - 1,
          Math.max(0, Math.floor(py / (ctx.tileCell + gap))),
        );
        const idx = col * ctx.tileRows + row;
        if (dropIndexRef.current !== idx) {
          dropIndexRef.current = idx;
          setDropCell(idx);
        }
      }
      return;
    }
    if (!ctx.autoArrange) {
      const next: IconPosMap = { ...iconPosRef.current };
      for (const k of d.keys) {
        const o = d.base.get(k);
        if (!o) continue;
        next[k] = clampIconPos(
          { x: o.x + dx, y: o.y + dy },
          ctx.w,
          ctx.h,
          ctx.cellW,
          ctx.cellH,
        );
      }
      iconPosRef.current = next;
      setIconPos(next);
    }
  }, []);

  const onDragUpCb = useCallback(() => {
    window.removeEventListener("pointermove", onDragMoveCb);
    const d = dragRef.current;
    dragRef.current = null;
    setTrashOver(false);
    setDragChip(null);
    const dropIdx = dropIndexRef.current;
    dropIndexRef.current = null;
    setDropCell(null);
    if (!d || !d.moved) return;
    suppressClickRef.current = Date.now();
    const fileIds = d.keys
      .filter((k) => k.startsWith("file:"))
      .map((k) => k.slice("file:".length));
    if (dragCtxRef.current.tile) {
      // Tile mode drop: files over the trash can still go to
      // the trash; anything else is a grid reorder (swap onto an
      // occupied cell, insert at/past the end). Positions are
      // never written in tile mode.
      if (d.overTrash && fileIds.length > 0) {
        const dragged = new Set(d.keys);
        void moveFilesToTrash(fileIds).then(() => {
          actionsRef.current.reloadDeskFiles();
          actionsRef.current.reloadTrashCount();
          setSelectedKeys((prev) => prev.filter((k) => !dragged.has(k)));
        });
        return;
      }
      if (dragCtxRef.current.tileReorderOk && dropIdx !== null) {
        const order = gridItemsRef.current.map((i) => i.key);
        const draggedKeys = d.keys.filter((k) => order.includes(k));
        if (draggedKeys.length > 0) {
          if (
            draggedKeys.length === 1 &&
            dropIdx < order.length &&
            order[dropIdx] !== draggedKeys[0]
          ) {
            const next = [...order];
            const from = next.indexOf(draggedKeys[0]);
            const tmp = next[dropIdx];
            next[dropIdx] = draggedKeys[0];
            next[from] = tmp;
            setTileOrder(next);
          } else if (draggedKeys.length === 1 && order[dropIdx] === draggedKeys[0]) {
            /* dropped back onto its own cell: nothing to do */
          } else {
            const rest = order.filter((k) => !draggedKeys.includes(k));
            const at = Math.min(dropIdx, rest.length);
            setTileOrder([...rest.slice(0, at), ...draggedKeys, ...rest.slice(at)]);
          }
        }
      }
      return;
    }
    if (d.overTrash && fileIds.length > 0) {
      // Snap every dragged icon back to where it was; the files
      // leave the desktop, and the rest never really moved.
      const next: IconPosMap = { ...iconPosRef.current };
      for (const k of d.keys) {
        const s = d.stored.get(k);
        if (s) next[k] = s;
        else delete next[k];
      }
      iconPosRef.current = next;
      setIconPos(next);
      saveIconPositions(next);
      const dragged = new Set(d.keys);
      void moveFilesToTrash(fileIds).then(() => {
        actionsRef.current.reloadDeskFiles();
        actionsRef.current.reloadTrashCount();
        setSelectedKeys((prev) => prev.filter((k) => !dragged.has(k)));
      });
      return;
    }
    if (!dragCtxRef.current.autoArrange) {
      saveIconPositions(iconPosRef.current);
    }
  }, [onDragMoveCb]);

  const onBandMoveCb = useCallback((e: PointerEvent) => {
    const b = bandRef.current;
    const root = rootRef.current;
    if (!b || !root) return;
    const rr = root.getBoundingClientRect();
    const x = e.clientX - rr.left;
    const y = e.clientY - rr.top;
    setBand({ x0: b.startX, y0: b.startY, x1: x, y1: y });
    const left = rr.left + Math.min(b.startX, x);
    const right = rr.left + Math.max(b.startX, x);
    const top = rr.top + Math.min(b.startY, y);
    const bottom = rr.top + Math.max(b.startY, y);
    const hits: string[] = [];
    root.querySelectorAll("[data-icon-key]").forEach((el) => {
      const key = el.getAttribute("data-icon-key");
      if (!key || key === "trash") return;
      const r = el.getBoundingClientRect();
      if (r.left < right && r.right > left && r.top < bottom && r.bottom > top) {
        hits.push(key);
      }
    });
    setSelectedKeys([
      ...b.base,
      ...hits.filter((k) => !b.base.includes(k)),
    ]);
  }, []);

  const onBandUpCb = useCallback(() => {
    window.removeEventListener("pointermove", onBandMoveCb);
    bandRef.current = null;
    setBand(null);
  }, [onBandMoveCb]);

  const onIconPointerDown = (e: ReactPointerEvent, item: DeskItem) => {
    if (e.button !== 0) return;
    const key = item.key;
    let keys: string[];
    if (e.ctrlKey || e.metaKey) {
      if (selectedKeys.includes(key)) {
        // Ctrl-click toggles OFF: select-only, no drag.
        setSelectedKeys(selectedKeys.filter((k) => k !== key));
        return;
      }
      keys = [...selectedKeys, key];
      setSelectedKeys(keys);
    } else if (selectedKeys.includes(key)) {
      keys = selectedKeys;
    } else {
      keys = [key];
      setSelectedKeys(keys);
    }
    const root = rootRef.current;
    const rr = root?.getBoundingClientRect();
    const base = new Map<string, IconPos>();
    const stored = new Map<string, IconPos | null>();
    for (const k of keys) {
      const s = iconPosRef.current[k] ?? null;
      stored.set(k, s);
      if (s) {
        base.set(k, s);
      } else {
        const el = root?.querySelector(`[data-icon-key="${k}"]`);
        if (el && rr) {
          const r = el.getBoundingClientRect();
          base.set(k, { x: r.left - rr.left, y: r.top - rr.top });
        }
      }
    }
    dragRef.current = {
      keys,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      overTrash: false,
      base,
      stored,
      label:
        deskLabelOf(item) + (keys.length > 1 ? ` +${keys.length - 1}` : ""),
    };
    window.addEventListener("pointermove", onDragMoveCb);
    window.addEventListener("pointerup", onDragUpCb, { once: true });
    window.addEventListener("pointercancel", onDragUpCb, { once: true });
  };

  // Rubber band starts only on genuinely empty desktop surface:
  // the root itself (wallpaper) or the icon grid's empty cells.
  // Icons (data-icon-key), windows (section), bars, widgets and
  // every other control never start one.
  const onDeskPointerDown = (e: ReactPointerEvent) => {
    if (!pcDesktop || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const isSurface =
      target === e.currentTarget || target.hasAttribute("data-desk-grid");
    if (!isSurface) return;
    const root = rootRef.current;
    if (!root) return;
    const rr = root.getBoundingClientRect();
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const startX = e.clientX - rr.left;
    const startY = e.clientY - rr.top;
    bandRef.current = {
      startX,
      startY,
      base: additive ? selectedKeysRef.current : [],
    };
    if (!additive) setSelectedKeys([]);
    setBand({ x0: startX, y0: startY, x1: startX, y1: startY });
    window.addEventListener("pointermove", onBandMoveCb);
    window.addEventListener("pointerup", onBandUpCb, { once: true });
    window.addEventListener("pointercancel", onBandUpCb, { once: true });
  };

  // Bulk keyboard ops on the current selection (PC desktop only):
  // Delete → selected files to the trash, Enter → open all,
  // Escape → clear. Never while typing in a field.
  useEffect(() => {
    if (!pcDesktop) return;
    const onKey = (e: KeyboardEvent) => {
      const keys = selectedKeysRef.current;
      if (keys.length === 0) return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "BUTTON" ||
          el.tagName === "A" ||
          el.isContentEditable)
      ) {
        // A focused control (including a desktop icon itself, whose
        // own Enter/Space handler opens it) keeps its native keys.
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        const fileIds = keys
          .filter((k) => k.startsWith("file:"))
          .map((k) => k.slice("file:".length));
        if (fileIds.length === 0) return;
        e.preventDefault();
        void moveFilesToTrash(fileIds).then(() => {
          actionsRef.current.reloadDeskFiles();
          actionsRef.current.reloadTrashCount();
          setSelectedKeys([]);
        });
      } else if (e.key === "Enter") {
        e.preventDefault();
        openDeskKeysRef.current(keys);
      } else if (e.key === "Escape") {
        setSelectedKeys([]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pcDesktop]);

  const renderDeskItem = (item: DeskItem, freePos?: IconPos) => {
    const selected = selectedSet.has(item.key);
    const isTrash = item.kind === "trash";
    const fileKind = item.kind === "file" ? vfsFileKind(item.file) : null;
    // Tile mode: the button IS the tile face (themed surface +
    // border via inline style, since those are theme tokens).
    // Selection and trash-hover are drawn as inset rings so they
    // compose with the face colour instead of replacing it.
    const itemStyle: CSSProperties = {
      ...(freePos
        ? { position: "absolute", left: freePos.x, top: freePos.y, zIndex: 6 }
        : undefined),
      ...(tileMode
        ? {
            // The fitted cell size (tileFit) wins over the fixed
            // cellCls geometry so the whole field stays on screen.
            width: tileFit.cell,
            height: tileFit.cell,
            backgroundColor: "var(--os-surface)",
            color: "var(--os-text)",
            boxShadow: selected
              ? "inset 0 0 0 2px var(--os-accent), inset 0 0 0 4px rgba(255,255,255,0.12)"
              : isTrash && trashOver
                ? "inset 0 0 0 2px #f87171"
                : "inset 0 0 0 1px var(--os-border)",
          }
        : undefined),
    };
    const itemIconPx = tileMode ? tileFit.icon : iconPx;
    return (
      <button
        key={item.key}
        data-icon-key={item.key}
        className={
          tileMode
            ? `flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 transition-transform duration-150 hover:scale-105 rounded-2xl backdrop-blur-md focus:shadow-[inset_0_0_0_2px_var(--os-accent)] focus:outline-none ${cellCls} ${
                isTrash && trashOver ? "scale-105" : ""
              }`
            : `flex flex-col items-center justify-start gap-1 rounded-xl px-2 py-2 text-slate-100 transition-transform duration-150 hover:scale-105 hover:bg-white/10 focus:bg-white/15 ${cellCls} ${
                selected
                  ? "bg-sky-400/30 ring-2 ring-sky-200 hover:bg-sky-400/30"
                  : ""
              } ${
                isTrash && trashOver
                  ? "scale-105 bg-red-400/40 ring-2 ring-red-300 hover:bg-red-400/40"
                  : ""
              }`
        }
        style={itemStyle}
        onPointerDown={(e) => onIconPointerDown(e, item)}
        onDragStart={(e) => e.preventDefault()}
        onDoubleClick={() => openDeskItem(item)}
        onClick={(e) => {
          // A drag that just ended must not turn into an open.
          if (Date.now() - suppressClickRef.current < 300) return;
          // Tile mode opens on a single click (2026-12-16,
          // external review #5): a tile face reads as a button,
          // so requiring a double click confused first-time
          // users. The rapid-repeat guard in openDeskItem keeps
          // the trailing double-click event from opening twice.
          // Classic icon mode keeps double-click on fine pointers;
          // single click also opens on touch devices (no
          // double-tap detect), exactly like the classic grid icons.
          if (
            e.detail === 1 &&
            (tileMode || matchMedia("(pointer: coarse)").matches)
          ) {
            openDeskItem(item);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openDeskItem(item);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!selectedKeys.includes(item.key)) setSelectedKeys([item.key]);
          const keys = selectedKeys.includes(item.key)
            ? selectedKeys
            : [item.key];
          setPinMenu(null);
          setIconMenu({ x: e.clientX, y: e.clientY, keys });
        }}
        onDragOver={(e) => {
          // The trash can also accepts VFS file drags from the
          // file-manager apps (Wave 5 payload), not just desktop
          // pointer drags.
          if (!isTrash || !hasVfsDrag(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setTrashOver(true);
        }}
        onDragLeave={() => {
          if (isTrash) setTrashOver(false);
        }}
        onDrop={(e) => {
          if (!isTrash || !hasVfsDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          setTrashOver(false);
          void resolveVfsDropFile(e).then((f) => {
            if (f) trashDeskKeys([`file:${f.id}`]);
          });
        }}
        title={deskLabelOf(item)}
      >
        {item.kind === "app" && (
          <>
            <AppIcon
              appId={item.app.id}
              size={itemIconPx}
              className={justInstalled.has(item.app.id) ? "app-just-installed" : ""}
            />
            <span className={tileLabelCls}>
              {appTitle(item.app)}
            </span>
          </>
        )}
        {item.kind === "file" && (
          <>
            <span
              className="relative flex items-center justify-center rounded-[10px] bg-white/90 shadow ring-1 ring-black/10"
              style={{ width: itemIconPx, height: itemIconPx }}
            >
              <LucideGlyph
                name={
                  fileKind === "image"
                    ? "image"
                    : fileKind === "other"
                      ? "file-archive"
                      : "file-text"
                }
                size={Math.max(18, itemIconPx - 14)}
                color="#475569"
              />
              {item.file.locked && (
                <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-800 ring-1 ring-white/60">
                  <LucideGlyph name="lock-keyhole" size={9} color="#fff" />
                </span>
              )}
            </span>
            <span className={tileLabelCls}>
              {item.file.name}
            </span>
          </>
        )}
        {item.kind === "site" && (
          <>
            <span className="relative flex h-11 w-11 items-center justify-center rounded-[10px] bg-white/90 text-base font-bold text-slate-700 shadow ring-1 ring-black/10">
              {item.site.title.trim().charAt(0) || <LucideGlyph name="link" size={16} color="#475569" />}
              {item.site.favicon && (
                <img
                  src={item.site.favicon}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 m-auto h-6 w-6"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              )}
            </span>
            <span className={tileLabelCls}>
              {item.site.title}
            </span>
          </>
        )}
        {item.kind === "trash" && (
          <>
            <span
              className="relative flex items-center justify-center"
              style={{ width: itemIconPx, height: itemIconPx }}
            >
              <LucideGlyph
                name="trash-2"
                size={itemIconPx - 4}
                color={
                  tileMode
                    ? trashCount > 0
                      ? "#f87171"
                      : "var(--os-text)"
                    : trashCount > 0
                      ? "#fecaca"
                      : "#e2e8f0"
                }
              />
              {trashCount > 0 && (
                <span className="absolute -right-2 -top-1 min-w-5 rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-4 text-white ring-1 ring-white/50">
                  {trashCount}
                </span>
              )}
            </span>
            <span className={tileLabelCls}>
              {t("ゴミ箱")}
            </span>
          </>
        )}
      </button>
    );
  };

  // Ubuntu workspaces (2026-12-03, theme fidelity pass 3): keep
  // the assignment store in step with the live window list, keep
  // focus on a window of the visible workspace (GNOME never leaves
  // focus on a window you cannot see), and offer the real
  // Ctrl+Alt+Arrow workspace switching. The store itself lives in
  // lib/workspaces; WindowFrame hides off-workspace windows.
  const wsState = useWorkspaceState();
  const wsVersion = useWorkspaceVersion();
  useEffect(() => {
    if (theme === "ubuntu") syncWorkspaces(wm.windows);
  }, [theme, wm.windows]);
  useEffect(() => {
    if (theme !== "ubuntu") return;
    const active = wm.windows.find((w) => w.id === wm.activeId);
    if (active && workspaceOf(active.id) === wsState.current) return;
    const top = wm.windows
      .filter((w) => workspaceOf(w.id) === wsState.current && !w.minimized)
      .sort((a, b) => b.z - a.z)[0];
    if (top && top.id !== wm.activeId) wm.focusWindow(top.id);
  }, [theme, wm.windows, wm.activeId, wsState.current, wsVersion, wm]);
  useEffect(() => {
    if (theme !== "ubuntu") return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      const count = workspaceCount(wm.windows);
      switchWorkspace(Math.max(0, Math.min(count - 1, wsState.current + dir)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [theme, wm.windows, wsState.current]);

  // Virtual desks (Wave 3 generalization): Ctrl+Alt+Arrow switches
  // desks in every theme except Ubuntu, whose GNOME workspaces own
  // those keys (the effect above). Inert until a second desk
  // exists, so single-desk users never notice it.
  useEffect(() => {
    if (theme === "ubuntu") return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      if (wm.desks.length < 2) return;
      e.preventDefault();
      const idx = wm.desks.findIndex((d) => d.id === wm.activeDeskId);
      const dir = e.key === "ArrowRight" ? 1 : -1;
      const next =
        wm.desks[Math.max(0, Math.min(wm.desks.length - 1, idx + dir))];
      if (next && next.id !== wm.activeDeskId) wm.switchDesk(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [theme, wm]);

  // Smartphone mode: a completely different shell (home grid + dock +
  // full-screen apps) over the same window manager and app content.
  if (phoneActive || themeShellActive) {
    return (
      <PhoneShell
        variant={mobileTheme ? (theme === "androidtab" ? "android" : theme === "iphone" ? "ios" : theme) : "generic"}
        renderApp={(appId) => <AppContent appId={appId} />}
        onExitToDesktop={() => {
          if (isMobile || mobileTheme) setSessionDesktop(true);
          else updateSettings({ shellMode: "desktop" });
        }}
      />
    );
  }

  return (
    <div
      ref={rootRef}
      data-tour="desktop"
      className="relative h-full w-full overflow-hidden"
      onDragOver={(e) => {
        if (!dragHasHostFiles(e)) return;
        if ((e.target as HTMLElement).closest("section")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDeskDropOver(true);
      }}
      onDragLeave={(e) => {
        if (e.target === e.currentTarget) setDeskDropOver(false);
      }}
      onDrop={(e) => {
        setDeskDropOver(false);
        if (!dragHasHostFiles(e)) return;
        if ((e.target as HTMLElement).closest("section")) return;
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files ?? []);
        if (files.length > 0) {
          // Wave 9: the saved files appear as desktop icons at once.
          void saveDroppedFilesToDesktop(files).then(() => reloadDeskFiles());
        }
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) wm.setStartOpen(false);
        onDeskPointerDown(e);
      }}
      onContextMenu={(e) => {
        // Wave 6 desktop context menu: only for genuinely empty
        // desktop — windows (section), bars (footer/header/nav),
        // icons and other controls (button/input/…) keep their own
        // behaviour. The pinned-site menu above all stays intact:
        // pinned icons are buttons, so they never reach this.
        const el = e.target as HTMLElement;
        if (el.closest("button, input, textarea, select, a, section, footer, header, nav")) {
          return;
        }
        e.preventDefault();
        setPinMenu(null);
        setDeskMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {/* Wave 12 wallpaper layer: the ONLY surface the per-desk
          wallpaper and the blur / dim filter apply to. Oversized
          by 32px on every side so blurred edges never show, and
          pointer-events-none so the desktop's own pointer and
          drag handling is untouched. Icons, windows and widgets
          all live above it and stay sharp. The Wave 8 live
          wallpaper canvas and the glow accents are part of the
          wallpaper, so they live inside this layer. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute ${effWallpaper.className}`}
        style={{
          inset: -32,
          backgroundImage: effWpImage ? `url(${effWpImage})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
          filter: wpFx,
        }}
      >
        {!effWpImage && isLiveWallpaperId(effWpId) && (
          <LiveWallpaper wallpaperId={effWpId} />
        )}
        {/* The wallpaper glow blobs are a house style, not an
            iPadOS one — a real iPad home screen is just the
            wallpaper (2026-12-08 fidelity pass). */}
        {theme !== "ios" && theme !== "iphone" && (
          <>
            <div className={`absolute -left-32 -top-32 h-96 w-96 rounded-full blur-3xl ${effWallpaper.glowA}`} />
            <div className={`absolute -bottom-40 right-10 h-[28rem] w-[28rem] rounded-full blur-3xl ${effWallpaper.glowB}`} />
          </>
        )}
      </div>

      {deskDropOver && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-sky-300 bg-sky-500/20 text-lg font-bold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
          {t("ファイルをドロップしてデスクトップに保存")}
        </div>
      )}
      {/* desktop icons: column-flow grid so all apps fit and wrap.
          On phones (≤480px): a row-flow 4-column grid with big tap targets
          that scrolls vertically instead. The ChromeOS theme shows NO
          desktop icons at all (2026-12-02, user fidelity note: a real
          Chromebook desktop is wallpaper only — apps live on the
          shelf and in the launcher). */}
      {theme !== "chromeos" && !pcDesktop && (
      <div
        className={
          isMobile
            ? "absolute inset-x-1 top-1 grid grid-cols-4 gap-1 overflow-y-auto pb-16"
            : theme === "ios"
              ? // iPadOS home screen: a centered row-flow grid of
                // large icons below the status bar, clear of the Dock.
                "absolute inset-x-0 top-10 mx-auto grid w-fit max-w-full grid-cols-4 gap-x-5 gap-y-6 overflow-y-auto px-6 pb-32 sm:grid-cols-5 md:grid-cols-6"
              : theme === "androidtab"
                ? // Android Tablet home: a wide centered grid with
                  // tablet spacing below the status bar, headed by
                  // the At a Glance date (rendered as first child).
                  "absolute inset-x-0 top-10 mx-auto grid w-fit max-w-full grid-cols-4 gap-x-6 gap-y-6 overflow-y-auto px-6 pb-32 sm:grid-cols-5 md:grid-cols-6"
                : isShort
                  ? // Short viewport (landscape phone etc.): the
                    // column-flow grid would collapse to 1–2 rows and
                    // spill off the right edge, so flow by rows across
                    // the full width and scroll vertically instead.
                    "absolute inset-x-2 top-2 grid grid-flow-row content-start gap-1 overflow-y-auto pb-24"
                  : "absolute left-2 top-2 grid grid-flow-col gap-1"
        }
        style={
          isMobile
            ? { maxHeight: "calc(100% - 3rem)" }
            : theme === "ios" || theme === "androidtab"
              ? // Tablet home grids: leave room for the DiscoverBar
                // (bottom 128px below 2xl where it clears the Pro banner).
                { maxHeight: wide2xl ? "calc(100% - 3rem)" : "calc(100% - 12rem)" }
              : isShort
                ? {
                    gridTemplateColumns: "repeat(auto-fill, 6rem)",
                    maxHeight: "calc(100% - 4rem)",
                    ...(shellThemeOf(settings) === "macos"
                      ? { top: "2.25rem" }
                      : shellThemeOf(settings) === "ubuntu"
                        ? { top: "2.5rem", left: "4rem" }
                        : {}),
                  }
                : {
                gridTemplateRows: `repeat(auto-fill, ${gridRow})`,
                maxWidth: "calc(100% - 1rem)",
                // Shell themes: keep icons clear of the bars —
                // macOS menu bar (top) + dock (bottom), Ubuntu top
                // bar + left dock. Win10/Win11/ChromeOS use the
                // classic top-left flow.
                ...(shellThemeOf(settings) === "macos"
                  ? {
                      // macOS desktop icons stack in columns from
                      // the TOP-RIGHT edge (2026-12-08 fidelity
                      // pass): anchor the column-flow grid to the
                      // right so new columns grow leftward.
                      top: "2.25rem",
                      maxHeight: wide2xl ? "calc(100% - 11rem)" : "calc(100% - 13.5rem)",
                      left: "auto",
                      right: "0.5rem",
                    }
                  : shellThemeOf(settings) === "ubuntu"
                    ? {
                        top: "2.5rem",
                        left: "4rem",
                        maxWidth: "calc(100% - 4.5rem)",
                        maxHeight: wide2xl ? "calc(100% - 6.5rem)" : "calc(100% - 13.5rem)",
                      }
                    : { maxHeight: wide2xl ? "calc(100% - 7.25rem)" : "calc(100% - 11.5rem)" }),
              }
        }
      >
        {theme === "androidtab" && !isMobile && (
          // At a Glance (Pixel Tablet home): the date at the head
          // of the grid. Real data only — the current date in the
          // UI language; no weather (this OS has no weather source
          // on the desktop, and a fake one is not an option).
          <div className="col-span-full px-2 pb-1 text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">
            <p className="text-xl font-medium">
              {(() => {
                const d = new Date();
                try {
                  return new Intl.DateTimeFormat(settings.lang, {
                    month: "long",
                    day: "numeric",
                    weekday: "long",
                  }).format(d);
                } catch {
                  return `${d.getMonth() + 1}月${d.getDate()}日（${["日", "月", "火", "水", "木", "金", "土"][d.getDay()]}）`;
                }
              })()}
            </p>
          </div>
        )}
        {(theme === "ios" || theme === "androidtab") && !isMobile ? (
          <>
          {homeFolders.items.map((item) => {
            if (item.kind === "folder") {
              const folder = item.folder;
              const entry = `folder:${folder.id}`;
              return (
                <button
                  key={entry}
                  data-home-entry={entry}
                  className={`flex h-[6.5rem] w-24 flex-col items-center justify-start gap-1 rounded-xl px-2 py-2 text-slate-100 transition-transform duration-150 hover:scale-105 hover:bg-white/10 focus:bg-white/15 ${
                    homeDrag.drag?.entry === entry ? "opacity-40" : ""
                  } ${
                    homeDrag.drag?.overFolder && homeDrag.drag?.overEntry === entry
                      ? "bg-sky-400/30 ring-2 ring-sky-300"
                      : ""
                  }`}
                  onPointerDown={(e) => {
                    homeLp.start(() => setHomeSheet({ type: "folderMenu", folderId: folder.id }));
                    homeDrag.start(entry)(e);
                  }}
                  onPointerUp={homeLp.end}
                  onPointerLeave={homeLp.cancel}
                  onPointerCancel={homeLp.cancel}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setHomeSheet({ type: "folderMenu", folderId: folder.id });
                  }}
                  onClick={() => {
                    if (homeLp.wasLongPress() || homeDrag.wasDrag()) return;
                    setHomeSheet({ type: "folder", folderId: folder.id });
                  }}
                >
                  <span className="grid h-14 w-14 grid-cols-2 gap-0.5 rounded-[16px] bg-white/25 p-1.5 ring-1 ring-white/30 backdrop-blur">
                    {item.members.slice(0, 4).map((m) => (
                      <AppIcon key={m.id} appId={m.id} size={24} />
                    ))}
                    {item.members.length === 0 && (
                      <span className="col-span-2 flex items-center justify-center text-xl"><LucideGlyph name="folder-open" size={20} color="#fff" /></span>
                    )}
                  </span>
                  <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]">
                    {folder.name}
                  </span>
                </button>
              );
            }
            const app = item.app;
            const entry = `app:${app.id}`;
            return (
              <button
                key={app.id}
                data-home-entry={entry}
                className={`flex h-[6.5rem] w-24 flex-col items-center justify-start gap-1 rounded-xl px-2 py-2 text-slate-100 transition-transform duration-150 hover:scale-105 hover:bg-white/10 focus:bg-white/15 ${
                  homeDrag.drag?.entry === entry ? "opacity-40" : ""
                }`}
                onPointerDown={(e) => {
                  homeLp.start(() => setHomeSheet({ type: "appMenu", appId: app.id }));
                  homeDrag.start(entry)(e);
                }}
                onPointerUp={homeLp.end}
                onPointerLeave={homeLp.cancel}
                onPointerCancel={homeLp.cancel}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setHomeSheet({ type: "appMenu", appId: app.id });
                }}
                onDoubleClick={() => {
                  if (homeDrag.wasDrag()) return;
                  if (theme === "ios") return;
                  wm.openWindow(app.id, appTitle(app), app.icon);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    wm.openWindow(app.id, appTitle(app), app.icon);
                  }
                }}
                onClick={(e) => {
                  if (homeLp.wasLongPress() || homeDrag.wasDrag()) return;
                  if (
                    e.detail === 1 &&
                    (theme === "ios" || matchMedia("(pointer: coarse)").matches)
                  ) {
                    wm.openWindow(app.id, appTitle(app), app.icon);
                  }
                }}
                title={appTitle(app)}
              >
                <AppIcon
                  appId={app.id}
                  size={
                    iconSize === "large"
                      ? 64
                      : iconSize === "small"
                        ? 44
                        : theme === "ios"
                          ? 56
                          : 52
                  }
                  className={justInstalled.has(app.id) ? "app-just-installed" : ""}
                />
                <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]">
                  {appTitle(app)}
                </span>
              </button>
            );
          })}
          {pinnedSites.map((site) => renderPinnedSite(site, true))}
          </>
        ) : (
          <>
          {displayApps.map((app) => (
          <button
            key={app.id}
            style={tileFaceStyle}
            className={`flex flex-col items-center justify-start gap-1 px-2 py-2 text-slate-100 transition-transform duration-150 hover:scale-105 hover:bg-white/10 focus:bg-white/15 ${
              tileMode ? "rounded-2xl backdrop-blur-md" : "rounded-xl"
            } ${
              isMobile ? "h-[6.5rem] w-full" : theme === "ios" || theme === "androidtab" ? "h-[6.5rem] w-24" : cellCls
            }`}
            onDoubleClick={() => {
              // iPadOS home icons open on a single tap (below);
              // the trailing double-click must not reopen them.
              // Tile mode is the same: the first click already
              // opened it (review #5).
              if (theme === "ios" || tileMode) return;
              wm.openWindow(app.id, appTitle(app), app.icon);
            }}
            onKeyDown={(e) => {
              // Keyboard launch (audit 2026-11-27): a focused icon
              // must open with Enter / Space, not only on double
              // click. (A native button's click from the keyboard
              // carries detail === 0 and is handled below too.)
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                wm.openWindow(app.id, appTitle(app), app.icon);
              }
            }}
            onClick={(e) => {
              // Single click also opens on touch devices (no double-tap detect).
              // iPadOS home icons open on a single tap/click for
              // every pointer type, like the real thing
              // (2026-12-08 fidelity pass).
              if (
                e.detail === 1 &&
                (theme === "ios" || tileMode || matchMedia("(pointer: coarse)").matches)
              ) {
                wm.openWindow(app.id, appTitle(app), app.icon);
              }
            }}
            title={theme === "ios" || tileMode ? appTitle(app) : `Double-click to open ${appTitle(app)}`}
          >
            <AppIcon
              appId={app.id}
              size={isMobile ? 52 : theme === "ios" ? 56 : theme === "androidtab" ? 52 : iconPx}
              className={justInstalled.has(app.id) ? "app-just-installed" : ""}
            />
            <span className={tileLabelCls}>
              {appTitle(app)}
            </span>
          </button>
          ))}
          {pinnedSites.map((site) => renderPinnedSite(site, false))}
          </>
        )}
      </div>
      )}

      {/* Wave 9 PC desktop layer: the permanent trash can, the
          installed apps, the VFS desktop-folder files and the
          pinned sites as ONE selectable item set. Unmoved icons
          flow through the theme grid (same geometry as the
          classic branch above); with auto-arrange OFF, icons the
          user dragged out render at their stored free positions
          as direct children of the desktop root instead. */}
      {pcDesktop && (
        <div
          data-desk-grid
          className={`absolute left-2 top-2 grid grid-flow-col ${tileMode ? "gap-2" : "gap-1"}`}
          style={{
            // Tile mode pins the fitted row count / cell size
            // (tileFit) so the field can never overflow the
            // desktop; classic mode keeps auto-fill.
            gridTemplateRows:
              tileMode && tileFit.rows > 0
                ? `repeat(${tileFit.rows}, ${tileFit.cell}px)`
                : `repeat(auto-fill, ${gridRow})`,
            ...(theme === "macos"
              ? {
                  top: "2.25rem",
                  maxHeight: wide2xl ? "calc(100% - 11rem)" : "calc(100% - 13.5rem)",
                  left: "auto",
                  right: `calc(0.5rem + ${reserveR}px)`,
                  maxWidth: `calc(100% - 1rem - ${reserveL + reserveR}px)`,
                }
              : theme === "ubuntu"
                ? {
                    top: "2.5rem",
                    left: `calc(4rem + ${reserveL}px)`,
                    maxWidth: `calc(100% - 4.5rem - ${reserveL + reserveR}px)`,
                    maxHeight: wide2xl ? "calc(100% - 6.5rem)" : "calc(100% - 13.5rem)",
                  }
                : {
                    left: `calc(0.5rem + ${reserveL}px)`,
                    maxWidth: `calc(100% - 1rem - ${reserveL + reserveR}px)`,
                    maxHeight: wide2xl ? "calc(100% - 7rem)" : "calc(100% - 11.5rem)",
                  }),
            // Tile mode at the 64px floor with a huge field:
            // scroll inside the grid instead of spilling.
            ...(tileMode && tileFit.overflow
              ? { overflowX: "auto" as const, overflowY: "auto" as const }
              : undefined),
          }}
        >
          {gridItems.map((item) => renderDeskItem(item))}
          {tileMode && dropCell !== null && tileFit.rows > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-[7] rounded-2xl ring-2 ring-sky-300"
              style={{
                left: Math.floor(dropCell / tileFit.rows) * (tileFit.cell + 8),
                top: (dropCell % tileFit.rows) * (tileFit.cell + 8),
                width: tileFit.cell,
                height: tileFit.cell,
              }}
            />
          )}
        </div>
      )}
      {pcDesktop &&
        freeItems.map((item) =>
          renderDeskItem(
            item,
            clampIconPos(
              iconPos[item.key],
              rootSize.w || 9999,
              rootSize.h ? Math.max(0, rootSize.h - deskBarReserve) : 9999,
              cellW,
              cellH,
            ),
          ),
        )}

      {/* Rubber-band selection rectangle (Wave 9) */}
      {band && (
        <div
          className="pointer-events-none absolute z-[60] border border-sky-300 bg-sky-400/20"
          style={{
            left: Math.min(band.x0, band.x1),
            top: Math.min(band.y0, band.y1),
            width: Math.abs(band.x1 - band.x0),
            height: Math.abs(band.y1 - band.y0),
          }}
        />
      )}

      {/* Drag chip following the pointer during an icon drag */}
      {dragChip && (
        <div
          className="pointer-events-none fixed z-[10060] max-w-56 truncate rounded-lg bg-slate-900/85 px-2.5 py-1.5 text-xs font-medium text-white shadow-xl ring-1 ring-white/25"
          style={{ left: dragChip.x + 14, top: dragChip.y + 16 }}
        >
          {dragChip.label}
          {trashOver && <> → {t("ゴミ箱")}</>}
        </div>
      )}

      {/* Floating clone following the pointer during a tablet
          home-grid drag (lib/homeDrag). */}
      {homeDrag.drag &&
        (() => {
          const d = homeDrag.drag;
          const item = homeFolders.items.find((i) =>
            i.kind === "folder"
              ? `folder:${i.folder.id}` === d.entry
              : `app:${i.app.id}` === d.entry,
          );
          if (!item) return null;
          return (
            <div
              className="pointer-events-none fixed z-[10100] flex w-24 -translate-x-1/2 -translate-y-1/2 scale-110 flex-col items-center gap-1 opacity-95"
              style={{ left: d.x, top: d.y }}
            >
              {item.kind === "folder" ? (
                <span className="grid h-14 w-14 grid-cols-2 gap-0.5 rounded-[16px] bg-white/25 p-1.5 ring-1 ring-white/30 backdrop-blur">
                  {item.members.slice(0, 4).map((m) => (
                    <AppIcon key={m.id} appId={m.id} size={24} />
                  ))}
                  {item.members.length === 0 && (
                    <span className="col-span-2 flex items-center justify-center text-xl"><LucideGlyph name="folder-open" size={20} color="#fff" /></span>
                  )}
                </span>
              ) : (
                <AppIcon appId={item.app.id} size={56} />
              )}
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]">
                {item.kind === "folder" ? item.folder.name : appTitle(item.app)}
              </span>
            </div>
          );
        })()}

      {/* Tablet home folder sheets (iPadOS / Android Tablet grids) */}
      {(theme === "ios" || theme === "androidtab") && !isMobile && (
        <HomeFolderSheets
          sheet={homeSheet}
          setSheet={setHomeSheet}
          folders={homeFolders.folders}
          folderById={homeFolders.folderById}
          apps={displayApps}
          onOpenApp={(app) => wm.openWindow(app.id, appTitle(app), app.icon)}
          moveAppToFolder={homeFolders.moveAppToFolder}
          removeAppFromFolder={homeFolders.removeAppFromFolder}
          createFolder={homeFolders.createFolder}
          renameFolder={homeFolders.renameFolder}
          deleteFolder={homeFolders.deleteFolder}
        />
      )}

      {/* No bottom-right hint caption in ANY shell theme
          (2026-12-08 fidelity program): no real OS — Windows,
          macOS, Ubuntu, ChromeOS, iPadOS, Android — prints a
          usage caption on its desktop / home screen. The block
          that used to render one here was removed for all eight
          themes (Chromebook 2026-12-04, iPadOS/macOS and the
          rest 2026-12-08). */}

      {/* iPadOS home-screen Search pill (2026-12-08): the real
          iPad shows a small Search pill just above the Dock; it
          opens the App Library here, whose search field filters
          the full catalogue. */}
      {theme === "ios" && !isMobile && (
        <button
          onClick={() => wm.setStartOpen(true)}
          className="absolute bottom-[104px] left-1/2 z-[8500] flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/25 px-3.5 py-1.5 text-[13px] font-medium text-white shadow ring-1 ring-white/30 backdrop-blur-xl transition hover:bg-white/35 active:scale-95"
          aria-label={t("検索")}
        >
          <LucideGlyph name="search" size={14} />
          {t("検索")}
        </button>
      )}

      {/* Pinned-site context menu (Wave 3): right-click a pinned
          site icon → open / unpin. Any click elsewhere dismisses. */}
      {pinMenu && (
        <div
          className="fixed inset-0 z-[10050]"
          onClick={() => setPinMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setPinMenu(null);
          }}
        >
          <MenuBox
            x={pinMenu.x}
            y={pinMenu.y}
            className="absolute min-w-44 overflow-hidden rounded-xl bg-white/95 py-1 shadow-xl ring-1 ring-black/15 backdrop-blur-xl dark:bg-slate-800/95"
          >
            <button
              className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
              onClick={() => {
                openPinnedSite(pinMenu.site);
                setPinMenu(null);
              }}
            >
              {t("ブラウザで開く")}
            </button>
            <button
              className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
              onClick={() => {
                unpinSite(pinMenu.site.url);
                setPinMenu(null);
              }}
            >
              {t("ピン留めを解除")}
            </button>
          </MenuBox>
        </div>
      )}

      {/* Desktop context menu (Wave 6): right-click on empty
          desktop. Skinned with the OS colour tokens so it follows
          the active shell theme. Every item is a real action:
          sort toggles the persisted name-order flag, the folder
          goes into the shared home-folder store (the same one the
          tablet home grids and phone shell render), icon size is
          the desktopIconSize setting applied by the grids above,
          and the two app entries open the real apps. */}
      {deskMenu && (
        <div
          className="fixed inset-0 z-[10050]"
          onClick={() => setDeskMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setDeskMenu(null);
          }}
        >
          <MenuBox
            x={deskMenu.x}
            y={deskMenu.y}
            className="os-panel absolute min-w-52 overflow-hidden rounded-xl py-1 shadow-2xl backdrop-blur-xl"
          >
            {(
              [
                {
                  label: t("名前順に整列"),
                  checked: sortAlpha,
                  run: () => {
                    const next = !sortAlpha;
                    setSortAlpha(next);
                    try {
                      localStorage.setItem(
                        "webos.desktop.sortAlpha.v1",
                        next ? "1" : "0",
                      );
                    } catch {
                      /* storage unavailable: session-only sort */
                    }
                  },
                },
                {
                  label: t("ジャンル順に整列"),
                  checked: sortGenre,
                  run: () => {
                    const next = !sortGenre;
                    setSortGenre(next);
                    try {
                      localStorage.setItem(
                        "webos.desktop.sortGenre.v1",
                        next ? "1" : "0",
                      );
                    } catch {
                      /* storage unavailable: session-only sort */
                    }
                  },
                },
                {
                  label: t("新規フォルダ"),
                  run: () => homeFolders.createFolder(t("フォルダ")),
                },
                {
                  label: t("壁紙スタジオを開く"),
                  run: () => {
                    const app = appById("wallpapers");
                    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
                  },
                },
                {
                  label: t("新規メモ"),
                  run: () => {
                    const app = appById("notepad");
                    if (app) wm.openWindow(app.id, appTitle(app), app.icon);
                  },
                },
              ] as { label: string; checked?: boolean; run: () => void }[]
            ).map((item) => (
              <button
                key={item.label}
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  item.run();
                  setDeskMenu(null);
                }}
                role="menuitem"
              >
                <span className="w-4 text-center text-xs">
                  {item.checked ? <LucideGlyph name="check" size={11} /> : ""}
                </span>
                {item.label}
              </button>
            ))}
            {tidyCandidates.length > 0 && (
              <button
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  runTidyDesktop();
                  setDeskMenu(null);
                }}
                role="menuitem"
              >
                <span className="w-4" />
                {t("よく使うものだけ残す")}
                <span className="os-muted text-xs">
                  ({t("{count}件を隠す", { count: tidyCandidates.length })})
                </span>
              </button>
            )}
            {hiddenDesktopApps.length > 0 && (
              <button
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  showAllDesktopApps();
                  setDeskMenu(null);
                }}
                role="menuitem"
              >
                <span className="w-4" />
                {t("隠したアイコンをすべて戻す")}
                <span className="os-muted text-xs">
                  ({hiddenDesktopApps.length})
                </span>
              </button>
            )}
            {pcDesktop && (
              <button
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  setAutoArrange(!autoArrange);
                  setDeskMenu(null);
                }}
                role="menuitem"
              >
                <span className="w-4 text-center text-xs">
                  {autoArrange ? <LucideGlyph name="check" size={11} /> : ""}
                </span>
                {t("自動整列")}
              </button>
            )}
            {pcDesktop && (
              <button
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  // Manual escape hatch for a piled-up desktop
                  // (2026-12-14 feedback): forget every stored
                  // free position so all icons flow back into
                  // the theme grid.
                  iconPosRef.current = {};
                  setIconPos({});
                  saveIconPositions({});
                  setDeskMenu(null);
                }}
                role="menuitem"
              >
                <span className="w-4" />
                {t("グリッドに自動整列（配置リセット）")}
              </button>
            )}
            <div
              className="mx-3 my-1 h-px"
              style={{ backgroundColor: "var(--os-border)" }}
            />
            <p className="os-muted px-4 pb-1 pt-1.5 text-[11px] font-medium">
              {t("アイコンサイズ")}
            </p>
            {(
              [
                { id: "large", label: t("大") },
                { id: "medium", label: t("中") },
                { id: "small", label: t("小") },
              ] as { id: "large" | "medium" | "small"; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  updateSettings({ desktopIconSize: opt.id });
                  setDeskMenu(null);
                }}
                role="menuitemradio"
                aria-checked={iconSize === opt.id}
              >
                <span className="w-4 text-center text-xs">
                  {iconSize === opt.id ? <LucideGlyph name="check" size={11} /> : ""}
                </span>
                {opt.label}
              </button>
            ))}
            <div
              className="mx-3 my-1 h-px"
              style={{ backgroundColor: "var(--os-border)" }}
            />
            <p className="os-muted px-4 pb-1 pt-1.5 text-[11px] font-medium">
              {t("表示形式")}
            </p>
            {(
              [
                { id: "tile", label: t("タイル") },
                { id: "icon", label: t("アイコン（従来）") },
              ] as { id: "tile" | "icon"; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  updateSettings({ desktopStyle: opt.id });
                  setDeskMenu(null);
                }}
                role="menuitemradio"
                aria-checked={tileMode === (opt.id === "tile")}
              >
                <span className="w-4 text-center text-xs">
                  {tileMode === (opt.id === "tile") ? <LucideGlyph name="check" size={11} /> : ""}
                </span>
                {opt.label}
              </button>
            ))}
            <div
              className="mx-3 my-1 h-px"
              style={{ backgroundColor: "var(--os-border)" }}
            />
            <button
              className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
              onClick={() => {
                updateSettings({ desktopWidgets: !settings.desktopWidgets });
                setDeskMenu(null);
              }}
              role="menuitem"
            >
              <span className="w-4 text-center text-xs">
                {settings.desktopWidgets ? <LucideGlyph name="check" size={11} /> : ""}
              </span>
              {t("ウィジェットを表示")}
            </button>
            <button
              className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10"
              onClick={() => {
                const app = appById("settings");
                if (app) wm.openWindow(app.id, appTitle(app), app.icon);
                setDeskMenu(null);
              }}
              role="menuitem"
            >
              <span className="w-4" />
              {t("ディスプレイ設定を開く")}
            </button>
            <div
              className="mx-3 my-1 h-px"
              style={{ backgroundColor: "var(--os-border)" }}
            />
            <button
              className={`flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition hover:bg-white/10 ${
                trashCount === 0 ? "opacity-50" : ""
              }`}
              onClick={() => {
                setDeskMenu(null);
                if (trashCount > 0) setConfirmEmptyTrash(true);
              }}
              role="menuitem"
            >
              <span className="w-4" />
              {t("ゴミ箱を空にする")}
              {trashCount > 0 && (
                <span className="os-muted text-xs">({trashCount})</span>
              )}
            </button>
          </MenuBox>
        </div>
      )}

      {/* Icon context menu (Wave 9): right-click on a desktop
          icon (or a multi-selection) — open all, move the files
          among them to the trash, unpin a pinned site, empty the
          trash from the trash can itself. */}
      {iconMenu && (
        <div
          className="fixed inset-0 z-[10050]"
          onClick={() => setIconMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setIconMenu(null);
          }}
        >
          <MenuBox
            x={iconMenu.x}
            y={iconMenu.y}
            className="os-panel absolute min-w-52 overflow-hidden rounded-xl py-1 shadow-2xl backdrop-blur-xl"
          >
            <button
              className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
              onClick={() => {
                openDeskKeys(iconMenu.keys);
                setIconMenu(null);
              }}
              role="menuitem"
            >
              {t("開く")}
            </button>
            {iconMenu.keys.length === 1 && iconMenu.keys[0].startsWith("app:") && (
              <button
                className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  togglePinnedApp(iconMenu.keys[0].slice(4));
                  setIconMenu(null);
                }}
                role="menuitem"
              >
                {isPinnedApp(iconMenu.keys[0].slice(4))
                  ? t("ピン留めを外す")
                  : <I18nText jp={"ピン留めする"} />}
              </button>
            )}
            {iconMenu.keys.length === 1 && iconMenu.keys[0].startsWith("app:") && (
              <button
                className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  requestIconPicker(iconMenu.keys[0].slice(4));
                  setIconMenu(null);
                }}
                role="menuitem"
              >
                {t("アイコンを変更")}
              </button>
            )}
            {iconMenu.keys.length > 0 &&
              iconMenu.keys.every((k) => k.startsWith("app:")) && (
                <button
                  className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
                  onClick={() => {
                    hideDesktopApps(
                      iconMenu.keys.map((k) => k.slice(4)),
                    );
                    setIconMenu(null);
                  }}
                  role="menuitem"
                >
                  {t("デスクトップから隠す")}
                </button>
              )}
            {iconMenu.keys.some((k) => k.startsWith("file:")) && (
              <button
                className="block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10"
                onClick={() => {
                  trashDeskKeys(iconMenu.keys);
                  setIconMenu(null);
                }}
                role="menuitem"
              >
                {t("ゴミ箱へ移動")}
              </button>
            )}
            {iconMenu.keys.length === 1 &&
              iconMenu.keys[0].startsWith("site:") && (
                <button
                  className="block w-full px-4 py-2 text-left text-sm text-red-500 transition hover:bg-white/10"
                  onClick={() => {
                    const site = pinnedSites.find(
                      (s) => `site:${s.id}` === iconMenu.keys[0],
                    );
                    if (site) unpinSite(site.url);
                    setIconMenu(null);
                  }}
                  role="menuitem"
                >
                  {t("ピン留めを解除")}
                </button>
              )}
            {iconMenu.keys.length === 1 && iconMenu.keys[0] === "trash" && (
              <button
                className={`block w-full px-4 py-2 text-left text-sm transition hover:bg-white/10 ${
                  trashCount === 0 ? "opacity-50" : ""
                }`}
                onClick={() => {
                  setIconMenu(null);
                  if (trashCount > 0) setConfirmEmptyTrash(true);
                }}
                role="menuitem"
              >
                {t("ゴミ箱を空にする")}
                {trashCount > 0 && (
                  <span className="os-muted ml-1 text-xs">({trashCount})</span>
                )}
              </button>
            )}
          </MenuBox>
        </div>
      )}

      {/* Empty-trash confirmation (Wave 9): permanent deletion
          always asks first; the delete itself is lib/desktopTrash
          → lib/vfs trashClear, the same one TrashApp calls. */}
      {confirmEmptyTrash && (
        <div
          className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/40"
          onClick={() => setConfirmEmptyTrash(false)}
        >
          <div
            className="os-panel w-80 max-w-[92vw] rounded-2xl p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="alertdialog"
            aria-modal="true"
          >
            <p className="text-sm font-semibold">{t("ゴミ箱を空にしますか？")}</p>
            <p className="os-muted mt-2 text-xs leading-relaxed">
              {t("ゴミ箱の中身はすべて完全に削除され、元に戻せません。")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                className="rounded-lg px-3 py-1.5 text-sm transition hover:bg-white/10"
                onClick={() => setConfirmEmptyTrash(false)}
              >
                {t("キャンセル")}
              </button>
              <button
                className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-red-500"
                onClick={() => {
                  setConfirmEmptyTrash(false);
                  void emptyDesktopTrash().then((ok) => {
                    if (ok) reloadTrashCount();
                  });
                }}
              >
                {t("空にする")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop widgets (Wave 3): clock / weather / sticky note /
          system status cards over the wallpaper, under the
          windows. Windowed shell only — the phone shell has its
          own home screen. Visibility is the desktopWidgets
          setting (lib/settings). */}
      <DesktopWidgets />

      {/* windows. Windows on other virtual desks stay MOUNTED but
          hidden (the same trick minimized windows use), so
          switching desks never loses app state. */}
      {wm.windows.map((win) => {
        const offDesk =
          (win.deskId ?? wm.desks[0]?.id) !== wm.activeDeskId;
        return (
          <div key={win.id} style={offDesk ? { display: "none" } : undefined}>
            <WindowFrame win={win}>
              <AppContent appId={win.appId} />
            </WindowFrame>
          </div>
        );
      })}

      <StartMenu />
      <PinMenuHost />
      <WindowOverview />
      <DesksOverview />
      <FileLinkPrompt />
      <SnapAssist />
      {theme === "ios" && !isMobile && <StageManagerStrip />}
      <Taskbar />
      {/* Discover bar (2026-12-30): always-visible Spotlight search pill +
          tour / feedback / games entries (components/DiscoverBar).
          Windowed shell only; the phone shell keeps its own search. */}
      <DiscoverBar />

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
  // Boot sequence (lib/boot): the desktop is really on screen now.
  useEffect(() => {
    signalShellReady();
  }, []);
  return (
    <>
      <DesktopInner />
      {/* Guest-mode banner (Wave 7): a guest session must be
          recognisable at a glance, and exitable from anywhere.
          Static check is safe: entering / leaving guest mode
          reloads the page (lib/users). */}
      {isGuestSession() && (
        <div className="fixed left-1/2 top-2 z-[19500] flex max-w-[94vw] -translate-x-1/2 items-center gap-2 rounded-full bg-amber-500/95 py-1.5 pl-3 pr-1.5 text-xs font-medium text-amber-950 shadow-lg">
          <span aria-hidden="true"><LucideGlyph name="user" size={13} /></span>
          <span className="truncate">
            {t("ゲストとして利用中")}
            <span className="hidden sm:inline"> — {t("ゲストモードではデータは保存されません。終了するとすべて消えます。")}</span>
          </span>
          <button
            type="button"
            onClick={() => exitGuestMode()}
            className="shrink-0 rounded-full bg-amber-950/85 px-3 py-1.5 text-xs font-semibold text-amber-50 hover:bg-amber-950"
          >
            {t("ゲストを終了")}
          </button>
        </div>
      )}
      <WhatsNewAutoOpener />
      <UpdatePromptDialog />
      <MiniPlayer />
      <Screensaver />
      {/* Wave 8 easter egg: fake crash screen (BSOD / kernel
          panic). Pure overlay theatre — see components/FakeCrash. */}
      <FakeCrash />
      {/* Wave 3 shell hotkeys: Spotlight (Ctrl+K / Alt+Space),
          clipboard history panel (Alt+V) and the Esc×3 panic lock.
          Mounted here so they cover both the windowed desktop and
          the phone shell. */}
      <ShellHotkeys />
      {/* Custom-icon picker (2026-12-16): the 「アイコンを変更」
          dialog behind every app context menu. Mounted with the
          other shell-wide hosts so the phone shell reaches it too. */}
      <CustomIconPickerHost />
      {/* First-visit guided tour (2026-12-28): 3 steps, skippable;
          re-openable from Settings → デザイン. */}
      <GuidedTourHost />
      {/* Quick dock (2026-12-30): 「友だちに送る」 entry + 「🎁 広告で特典」
          chip (points / every-3rd-pass progress) — small anchored pills,
          no modal, no auto-popup. */}
      <QuickDock />
      {/* Quick rating card (2026-12-31 owner request: 「みんなから評価とか
         フィードバックを貰いたい」): a quiet corner card (★1〜5 + tags +
         ひとこと) shown every few days on the free desktop, hidden while
         a window / phone app is in front. */}
      <QuickFeedbackCard />
    </>
  );
}
