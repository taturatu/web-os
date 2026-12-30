import { useEffect, useMemo, useRef, useState } from "react";
import { APPS, HIDDEN_APPS, SEARCH_ALIASES, appById, appTitle, type AppDef } from "../apps/registry";
import { useSupporterAppUnlocked } from "../lib/supporterRewards";
import { useDevMode } from "../lib/devMode";
import { useInstalledApps } from "../lib/installedApps";
import { setPendingStoreQuery } from "../lib/storeIntent";
import { requestBrowserOpen } from "../lib/browserIntent";
import { applyMode, useModes, type ModeAppLaunch } from "../lib/modes";
import { openModesPanel } from "./ModesPanel";
import {
  SHELL_THEMES,
  SHARE_WALLPAPERS,
  WALLPAPERS,
  getSettings,
  setShellTheme,
  updateSettings,
} from "../lib/settings";
import { LIVE_WALLPAPERS } from "../lib/liveWallpaper";
import { OS_SKINS, applyOsSkin, findOsSkin } from "../lib/osSkins";
import { getShareRewardState } from "../lib/shareRewards";
import { lockNow } from "../lib/users";
import { addScheduled, startNotificationScheduler } from "../lib/notifySchedule";
import { postNotification } from "../lib/notify";
import { requestTranslate } from "../lib/translateIntent";
import { showFakeCrash } from "./FakeCrash";
import "../lib/i18n/wave8theme";
import "../lib/i18n/wave8";
import { useWindowManager } from "../wm/WindowManager";
import { t } from "../lib/i18n";
import AppIcon, { LucideGlyph, NamedIcon } from "./AppIcon";
import {
  speechRecognitionSupported,
  startDictation,
  type DictationHandle,
} from "../lib/speech";
import {
  ensureContentIndex,
  searchContent,
  subscribeContentIndex,
} from "../lib/contentIndex";
import {
  requestHighlightTodo,
  requestOpenNote,
  requestSelectVFile,
  requestShowCalendarDate,
} from "../lib/contentIntent";
import { normalizedIncludes } from "../lib/searchNormalize";
import { requestRunRoutine, useRoutines } from "../lib/routines";
import { trackSpotlightSearch } from "../lib/activityAnalytics";

/**
 * Spotlight (Wave 3 shell feature): the central search palette
 * opened with Ctrl+K or Alt+Space (the hotkeys live in
 * components/ShellHotkeys). One input, five kinds of result:
 *
 *  - calculation: the query is a pure arithmetic expression → the
 *    result, computed with the Calculator app's whitelist pattern
 *    (character whitelist first, percent rewritten calculator-style;
 *    the string is never handed to Function unvalidated);
 *  - URL: the query looks like a URL → opened in the in-OS browser
 *    via lib/browserIntent's requestBrowserOpen;
 *  - windows: open windows whose title matches → focus switch;
 *  - apps: installed apps launch through the window manager;
 *    not-installed matches hand the query to the App Store through
 *    lib/storeIntent (same one-shot pattern the taskbar search
 *    uses) and open the store;
 *  - settings: jumps into the real Settings app sections (the
 *    Settings app has no section-deep-link mechanism, so these
 *    open the app itself);
 *  - shell actions: e.g. toggling the desktop widgets.
 *  - commands (Wave 8): a query starting with ">" switches the
 *    palette to command mode — theme <name> (lib/settings
 *    setShellTheme), timer <minutes> (a one-shot reservation in
 *    lib/notifySchedule, fired as an OS notification), lock
 *    (lib/users lockNow), translate <text> (lib/translateIntent
 *    into the Translate app's existing MyMemory path), and
 *    open <URL> (the same browser hand-off as plain URL queries).
 *    In command mode ONLY command rows are shown; the normal
 *    search below is untouched.
 *
 * Keyboard: ↑/↓ move, Enter runs, Esc closes (handled by the
 * parent ShellHotkeys for the toggle keys; Esc is local here).
 */

type Item =
  | { kind: "calc"; key: string; label: string; detail: string; run: () => void }
  | { kind: "url"; key: string; label: string; detail: string; run: () => void }
  | { kind: "window"; key: string; label: string; detail: string; winId: string; icon: string; run: () => void }
  | { kind: "app"; key: string; label: string; detail: string; app: AppDef; run: () => void }
  | { kind: "store"; key: string; label: string; detail: string; app: AppDef; run: () => void }
  | { kind: "setting"; key: string; label: string; detail: string; run: () => void }
  | { kind: "action"; key: string; label: string; detail: string; run: () => void }
  | { kind: "note" | "todo" | "file" | "history" | "event"; key: string; label: string; detail: string; run: () => void }
  | { kind: "command"; key: string; label: string; detail: string; run: () => void };

/** Calculator-style safe evaluation, mirroring apps/CalculatorApp's
 *  evaluate(): percent is rewritten to (n/100), full-width operator
 *  glyphs are normalised, and the expression must pass a strict
 *  character whitelist before Function ever sees it. Returns null
 *  when the input is not a valid finite arithmetic expression. */
export function evaluateExpression(expr: string): number | null {
  const js = expr
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
  if (!/^[0-9+\-*/.()% ]+$/.test(js)) return null;
  try {
    const result = Function(`"use strict"; return (${js})`)() as unknown;
    if (typeof result !== "number" || !isFinite(result)) return null;
    return Math.round(result * 1e10) / 1e10;
  } catch {
    return null;
  }
}

/** True when the query is plausibly a URL the browser should open:
 *  an explicit http(s) URL, or a bare host with a dot and no spaces. */
function looksLikeUrl(q: string): boolean {
  if (/^https?:\/\/\S+$/.test(q)) return true;
  if (/\s/.test(q)) return false;
  return /^(www\.)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/.test(q);
}

function normalizeUrl(q: string): string {
  return /^https?:\/\//.test(q) ? q : `https://${q}`;
}

/** Settings-app sections that really exist (apps/SettingsApp h2
 *  headings), with extra search keywords. There is no section
 *  deep-link mechanism in the Settings app, so choosing one opens
 *  the Settings app. */
const SETTING_SECTIONS: { label: string; keywords: string }[] = [
  { label: "ユーザー", keywords: "user account password lock ユーザー アカウント パスワード ロック" },
  { label: "言語", keywords: "language lang 言語" },
  { label: "壁紙", keywords: "wallpaper 壁紙 背景" },
  { label: "デザイン（レイアウト）", keywords: "design theme layout デザイン テーマ レイアウト" },
  { label: "シェルモード", keywords: "shell mode phone desktop シェルモード スマホ" },
  { label: "テーマ色（アクセント）", keywords: "accent color テーマ色 アクセント 色" },
  { label: "ストレージ", keywords: "storage ストレージ 容量 保存" },
  { label: "表示", keywords: "display night light 表示 夜間" },
  { label: "アクセシビリティ", keywords: "accessibility font contrast アクセシビリティ 文字 コントラスト" },
  { label: "時計", keywords: "clock 24h seconds 時計 秒" },
  { label: "初期設定", keywords: "setup wizard oobe 初期設定 セットアップ" },
];

export default function Spotlight({ onClose }: { onClose: () => void }) {
  const wm = useWindowManager();
  const { installed } = useInstalledApps();
  // Hidden apps join search only while effectively unlocked
  // (ad-gate reward, or developer mode — 2026-12-15).
  const supporterUnlocked = useSupporterAppUnlocked();
  const devMode = useDevMode();
  const { presets: modePresets } = useModes();
  const routines = useRoutines();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  // 声で探す (Wave 11 W11-8): dictation fills the query only —
  // nothing is launched from voice alone. Unsupported browsers
  // show a plain note under the input instead of a dead button.
  const voiceSupported = speechRecognitionSupported();
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const dictationRef = useRef<DictationHandle | null>(null);
  useEffect(
    () => () => {
      dictationRef.current?.stop();
      dictationRef.current = null;
    },
    [],
  );
  const toggleDictation = () => {
    if (listening) {
      dictationRef.current?.stop();
      dictationRef.current = null;
      setListening(false);
      return;
    }
    setVoiceNote("");
    setListening(true);
    dictationRef.current = startDictation(
      (text) => {
        setListening(false);
        dictationRef.current = null;
        setQuery(text);
        inputRef.current?.focus();
      },
      (reason) => {
        setListening(false);
        dictationRef.current = null;
        setVoiceNote(
          reason === "denied"
            ? t("マイクの使用が許可されませんでした。ブラウザの設定で許可すると声で探せます。")
            : reason === "empty"
              ? t("声を聞き取れませんでした。もう一度お試しください。")
              : t("音声入力を開始できませんでした。"),
        );
      },
    );
    if (!dictationRef.current) setListening(false);
  };
  // Wave 10 A1: the content index builds incrementally in the
  // background; bump a tick as each source lands so content results
  // can appear progressively.
  const [indexTick, setIndexTick] = useState(0);

  useEffect(() => {
    ensureContentIndex();
    return subscribeContentIndex(() => setIndexTick((n) => n + 1));
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo<Item[]>(() => {
    const q = query.trim();
    const out: Item[] = [];
    const openApp = (app: AppDef) => {
      wm.openWindow(app.id, appTitle(app), app.icon);
      onClose();
    };
    /** Open (or focus) an app window by registry id. */
    const openAppById = (appId: string) => {
      const def = APPS.find((a) => a.id === appId);
      if (!def) {
        onClose();
        return;
      }
      const existing = wm.windows.find((w) => w.appId === appId);
      if (existing) wm.taskbarActivate(existing.id);
      else wm.openWindow(def.id, appTitle(def), def.icon);
      onClose();
    };
    /** The browser hand-off shared by plain URL queries and the
     *  `> open` command. */
    const openUrlInBrowser = (url: string) => {
      requestBrowserOpen(url);
      const browser = APPS.find((a) => a.id === "browser");
      if (browser && !wm.windows.some((w) => w.appId === "browser")) {
        wm.openWindow(browser.id, appTitle(browser), browser.icon);
      } else {
        const win = wm.windows.find((w) => w.appId === "browser");
        if (win) wm.focusWindow(win.id);
      }
      onClose();
    };

    // 0) Command mode (Wave 8): ">" prefix. Only command rows are
    // returned; the normal search below never sees the query.
    if (q.startsWith(">")) {
      const cmds: Item[] = [];
      const pushCmd = (key: string, label: string, detail: string, run: () => void) =>
        cmds.push({ kind: "command", key, label, detail, run });
      const body = q.slice(1).trim();
      const lower = body.toLowerCase();
      const word = lower.split(/\s+/)[0] ?? "";
      const arg = body.slice(word.length).trim();
      const COMMANDS = ["theme", "skin", "wallpaper", "timer", "lock", "translate", "open"] as const;

      if (!COMMANDS.some((c) => word === c)) {
        // Still typing the command name (or an unknown one): offer
        // the commands it could become. Picking one completes the
        // input instead of running anything.
        for (const c of COMMANDS) {
          if (word && !c.startsWith(word)) continue;
          if (c === "lock") {
            pushCmd("cmd:lock", "> lock", t("画面をロックする"), () => {
              lockNow();
              onClose();
            });
          } else {
            pushCmd(`cmd:${c}`, `> ${c} `, t("コマンド"), () => setQuery(`> ${c} `));
          }
        }
        return cmds;
      }

      if (word === "theme") {
        const needle = arg.toLowerCase();
        const matches = SHELL_THEMES.filter(
          (th) =>
            !needle ||
            th.id.toLowerCase().includes(needle) ||
            th.name.toLowerCase().includes(needle),
        );
        if (matches.length === 0) {
          pushCmd("cmd:theme:none", "> theme", t("テーマ一覧を表示"), () => setQuery("> theme "));
        }
        for (const th of matches) {
          pushCmd(`cmd:theme:${th.id}`, `> theme ${th.name}`, t("テーマを「{name}」に切り替える", { name: th.name }), () => {
            setShellTheme(th.id);
            onClose();
          });
        }
      } else if (word === "skin") {
        const needle = arg.toLowerCase();
        const matches = OS_SKINS.filter(
          (s) =>
            !needle ||
            s.id.toLowerCase().includes(needle) ||
            s.name.toLowerCase().includes(needle) ||
            s.tagline.toLowerCase().includes(needle),
        );
        if (matches.length === 0) {
          pushCmd("cmd:skin:none", "> skin", t("OSスキン一覧を表示"), () => setQuery("> skin "));
        }
        for (const skin of matches) {
          pushCmd(`cmd:skin:${skin.id}`, `> skin ${skin.name}`, t("OSスキンを「{name}」に切り替える", { name: skin.name }), () => {
            applyOsSkin(skin.id);
            onClose();
          });
        }
      } else if (word === "wallpaper") {
        const needle = arg.toLowerCase();
        const shareUnlocked = (() => {
          const st = getShareRewardState();
          return st.creator || st.visitor;
        })();
        const pool = [
          ...WALLPAPERS.map((w) => ({ id: w.id, name: w.name, live: false })),
          ...LIVE_WALLPAPERS.map((w) => ({ id: w.id, name: t(w.name), live: true })),
          ...(shareUnlocked
            ? SHARE_WALLPAPERS.map((w) => ({ id: w.id, name: w.name, live: false }))
            : []),
        ];
        const matches = pool.filter(
          (w) => !needle || w.id.toLowerCase().includes(needle) || w.name.toLowerCase().includes(needle),
        );
        if (matches.length === 0) {
          pushCmd("cmd:wallpaper:none", "> wallpaper", t("壁紙一覧を表示"), () => setQuery("> wallpaper "));
        }
        for (const w of matches) {
          pushCmd(`cmd:wallpaper:${w.id}`, `> wallpaper ${w.name}`, w.live ? t("ライブ壁紙に切り替える") : t("壁紙を「{name}」に切り替える", { name: w.name }), () => {
            updateSettings({ wallpaperId: w.id });
            onClose();
          });
        }
      } else if (word === "lock") {
        pushCmd("cmd:lock", "> lock", t("画面をロックする"), () => {
          lockNow();
          onClose();
        });
      } else if (word === "timer") {
        const minutes = Number(arg);
        if (Number.isFinite(minutes) && minutes > 0 && minutes <= 1440) {
          const label = String(minutes);
          pushCmd("cmd:timer", `> timer ${label}`, t("{min}分のタイマーを開始", { min: label }), () => {
            // A one-shot reservation in the real scheduler; the
            // scheduler is started here so the timer fires even
            // if the notification centre was never opened.
            startNotificationScheduler();
            addScheduled({
              app: t("タイマー"),
              title: t("タイマー"),
              body: t("タイマーが終了しました"),
              at: Date.now() + minutes * 60_000,
              repeat: "none",
            });
            postNotification(
              t("タイマー"),
              t("タイマー"),
              t("{min}分のタイマーを開始しました。終了すると通知でお知らせします。", { min: label }),
            );
            onClose();
          });
        } else {
          pushCmd("cmd:timer:hint", "> timer", t("使い方：> timer 5 のように分を指定してください"), () => {});
        }
      } else if (word === "translate") {
        if (arg) {
          pushCmd("cmd:translate", `> translate ${arg}`, t("「{text}」を翻訳する", { text: arg }), () => {
            requestTranslate(arg);
            openAppById("translate");
          });
        } else {
          pushCmd("cmd:translate:hint", "> translate", t("使い方：> translate のあとに翻訳したい文を入力してください"), () => {});
        }
      } else if (word === "open") {
        if (arg && looksLikeUrl(arg)) {
          const url = normalizeUrl(arg);
          pushCmd("cmd:open", `> open ${url}`, t("{url} をブラウザで開く", { url }), () => openUrlInBrowser(url));
        } else {
          pushCmd("cmd:open:hint", "> open", t("使い方：> open のあとに URL を入力してください"), () => {});
        }
      }
      return cmds;
    }

    if (q) {
      // 1) Calculation — only when the query actually contains an
      // operator, so plain numbers / names don't grow a calc row.
      if (/[+\-*/×÷−]/.test(q) || q.includes("%")) {
        const value = evaluateExpression(q);
        if (value !== null) {
          out.push({
            kind: "calc",
            key: "calc",
            label: `${q} = ${value}`,
            detail: t("計算結果（クリックで電卓を開く）"),
            run: () => {
              const calc = APPS.find((a) => a.id === "calculator");
              if (calc) openApp(calc);
              else onClose();
            },
          });
        }
      }
      // 2) URL → in-OS browser.
      if (looksLikeUrl(q)) {
        const url = normalizeUrl(q);
        out.push({
          kind: "url",
          key: "url",
          label: url,
          detail: t("ブラウザで開く"),
          run: () => {
            requestBrowserOpen(url);
            const browser = APPS.find((a) => a.id === "browser");
            if (browser && !wm.windows.some((w) => w.appId === "browser")) {
              wm.openWindow(browser.id, appTitle(browser), browser.icon);
            } else {
              const win = wm.windows.find((w) => w.appId === "browser");
              if (win) wm.focusWindow(win.id);
            }
            onClose();
          },
        });
      }
    }

    const ql = q.toLowerCase();

    // 3) Open windows (always listed when the palette is empty, so
    // it doubles as a window switcher).
    for (const win of wm.windows) {
      if (q && !win.title.toLowerCase().includes(ql)) continue;
      out.push({
        kind: "window",
        key: `win:${win.id}`,
        label: win.title,
        detail: win.minimized ? t("最小化されたウィンドウ") : t("開いているウィンドウ"),
        winId: win.id,
        icon: win.icon,
        run: () => {
          wm.taskbarActivate(win.id);
          onClose();
        },
      });
    }

    if (q) {
      // 4) Apps: installed launch directly; the rest route to the
      // store with the query pre-filled. Matching runs through the
      // shared normaliser (Wave 10 A1): kana/katakana folding,
      // full/half width and romaji readings all match.
      const searchPool = supporterUnlocked ? [...APPS, ...HIDDEN_APPS] : APPS;
      const matches = searchPool.filter((app) => {
        if (normalizedIncludes(appTitle(app), q) || normalizedIncludes(app.id, q)) return true;
        return (SEARCH_ALIASES[app.id] ?? []).some((a) => normalizedIncludes(a, q));
      });
      for (const app of matches.slice(0, 8)) {
        if (
          installed.includes(app.id) ||
          (devMode && HIDDEN_APPS.some((h) => h.id === app.id))
        ) {
          out.push({
            kind: "app",
            key: `app:${app.id}`,
            label: appTitle(app),
            detail: t("アプリを開く"),
            app,
            run: () => openApp(app),
          });
        } else {
          out.push({
            kind: "store",
            key: `store:${app.id}`,
            label: appTitle(app),
            detail: t("ストアで探す（未インストール）"),
            app,
            run: () => {
              setPendingStoreQuery(q);
              const store = APPS.find((a) => a.id === "appstore");
              if (store) wm.openWindow(store.id, appTitle(store), store.icon);
              onClose();
            },
          });
        }
      }
      // 4.5) Content (Wave 10 A1): notes / todos / files from the
      // in-memory content index. Picking one deep-links into the
      // owning app via lib/contentIntent.
      void indexTick;
      for (const hit of searchContent(q, 6)) {
        const { entry, snippet } = hit;
        if (entry.kind === "note") {
          out.push({
            kind: "note",
            key: `note:${entry.id}`,
            label: entry.title,
            detail: snippet ?? t("メモ"),
            run: () => {
              requestOpenNote(entry.id);
              openAppById("notepad");
            },
          });
        } else if (entry.kind === "todo") {
          out.push({
            kind: "todo",
            key: `todo:${entry.id}`,
            label: entry.title,
            detail: t(entry.sub),
            run: () => {
              requestHighlightTodo(Number(entry.id));
              openAppById("todo");
            },
          });
        } else if (entry.kind === "history") {
          // Browser history (2026-12-18, A-3): reopen the page
          // through the browser's own one-shot intent.
          out.push({
            kind: "history",
            key: `history:${entry.id}`,
            label: entry.title,
            detail: t(entry.sub),
            run: () => {
              requestBrowserOpen(entry.id);
              openAppById("browser");
            },
          });
        } else if (entry.kind === "event") {
          // Calendar events (2026-12-18, A-3): jump the calendar
          // to the entry's date.
          out.push({
            kind: "event",
            key: `event:${entry.id}:${entry.title}`,
            label: entry.title,
            detail: t(entry.sub),
            run: () => {
              requestShowCalendarDate(entry.id);
              openAppById("calendar");
            },
          });
        } else {
          out.push({
            kind: "file",
            key: `file:${entry.id}`,
            label: entry.title,
            detail: t(entry.sub),
            run: () => {
              requestSelectVFile(entry.id);
              openAppById("vfiles");
            },
          });
        }
      }
      // 4.7) Theme / OS skin / wallpaper quick actions (2026-12-28).
      const themeAsk = "テーマ".includes(q) || "theme".startsWith(ql) || ql === "theme";
      for (const th of SHELL_THEMES) {
        if (themeAsk || th.id.toLowerCase().includes(ql) || th.name.toLowerCase().includes(ql)) {
          out.push({
            kind: "action",
            key: `theme:${th.id}`,
            label: `${t("テーマ")}：${th.name}`,
            detail: t("テーマを「{name}」に切り替える", { name: th.name }),
            run: () => {
              setShellTheme(th.id);
              onClose();
            },
          });
        }
      }
      const skinAsk = "スキン".includes(q) || "skin".startsWith(ql) || ql === "skin";
      for (const skin of OS_SKINS) {
        if (
          skinAsk ||
          skin.id.toLowerCase().includes(ql) ||
          skin.name.toLowerCase().includes(ql) ||
          findOsSkin(q)?.id === skin.id
        ) {
          out.push({
            kind: "action",
            key: `skin:${skin.id}`,
            label: `${t("OSスキン")}：${t(skin.name)}`,
            detail: t(skin.description),
            run: () => {
              applyOsSkin(skin.id);
              onClose();
            },
          });
        }
      }
      const wpAsk =
        "壁紙".includes(q) || "背景".includes(q) || "wallpaper".startsWith(ql) || ql === "wp";
      const shareState = getShareRewardState();
      const shareUnlocked = shareState.creator || shareState.visitor;
      const wpPool = [
        ...WALLPAPERS.map((w) => ({ id: w.id, name: w.name, live: false })),
        ...LIVE_WALLPAPERS.map((w) => ({ id: w.id, name: t(w.name), live: true })),
        ...(shareUnlocked
          ? SHARE_WALLPAPERS.map((w) => ({ id: w.id, name: w.name, live: false }))
          : []),
      ];
      for (const w of wpPool) {
        if (wpAsk || w.name.toLowerCase().includes(ql) || w.id.toLowerCase() === ql) {
          out.push({
            kind: "action",
            key: `wallpaper:${w.id}`,
            label: `${t("壁紙")}：${w.name}`,
            detail: w.live ? t("ライブ壁紙に切り替える") : t("壁紙を「{name}」に切り替える", { name: w.name }),
            run: () => {
              updateSettings({ wallpaperId: w.id });
              onClose();
            },
          });
        }
      }
      // 5) Settings jumps.
      for (const s of SETTING_SECTIONS) {
        if (s.keywords.toLowerCase().includes(ql) || s.label.toLowerCase().includes(ql) || "設定".includes(q)) {
          out.push({
            kind: "setting",
            key: `setting:${s.label}`,
            label: `${t("設定")}：${t(s.label)}`,
            detail: t("設定アプリを開く"),
            run: () => {
              const settings = APPS.find((a) => a.id === "settings");
              if (settings) openApp(settings);
              else onClose();
            },
          });
        }
      }
      // 6) Modes (Wave 5): one-shot environment preset switching —
      // shown when the query mentions modes or matches a preset
      // name, plus the editor entry.
      const modeQuery = "モード".includes(q) || "mode".startsWith(ql) || ql === "mode";
      const matchingModes = modePresets.filter(
        (p) => modeQuery || p.name.toLowerCase().includes(ql),
      );
      if (matchingModes.length > 0) {
        const launchModeApp = (app: ModeAppLaunch) => {
          const existing = wm.windows.find((w) => w.appId === app.appId);
          if (existing) wm.taskbarActivate(existing.id);
          else wm.openWindow(app.appId, app.title, app.icon);
        };
        const resolveModeApp = (appId: string): ModeAppLaunch | null => {
          const def = appById(appId);
          return def ? { appId: def.id, title: appTitle(def), icon: def.icon } : null;
        };
        for (const preset of matchingModes) {
          out.push({
            kind: "action",
            key: `mode:${preset.id}`,
            label: `${preset.icon} ${t("モード：{name}", { name: preset.name })}`,
            detail: t("モードを適用（壁紙・テーマ・アプリ）"),
            run: () => {
              applyMode(preset, launchModeApp, resolveModeApp);
              onClose();
            },
          });
        }
        out.push({
          kind: "action",
          key: "mode:edit",
          label: t("モードを編集"),
          detail: t("モードパネルを開く"),
          run: () => {
            openModesPanel();
            onClose();
          },
        });
      }
      // 6.5) Routines (2026-12-18, A-1): run a saved routine by
      // name, right from search. The engine on the Desktop side
      // executes the steps.
      const routineQuery =
        "ルーチン".includes(q) || "routine".startsWith(ql) || ql === "routine";
      const matchingRoutines = routines.filter(
        (r) => routineQuery || normalizedIncludes(r.name, q),
      );
      for (const r of matchingRoutines.slice(0, 4)) {
        out.push({
          kind: "action",
          key: `routine:${r.id}`,
          label: `${t("ルーチン：{name}", { name: r.name })}`,
          detail: t("ルーチンを実行（{n}ステップ）", { n: r.steps.length }),
          run: () => {
            requestRunRoutine(r.id, "manual");
            onClose();
          },
        });
      }
      // 7) Shell actions.
      // Wave 8 easter egg: crash-screen jokes, reachable only by
      // typing the magic words here (or the Konami code, or five
      // clicks on the About build line). Pure fake — see
      // components/FakeCrash.
      if (
        ql === "bsod" ||
        "ブルースクリーン".includes(q) ||
        "クラッシュ".includes(q)
      ) {
        out.push({
          kind: "action",
          key: "action:bsod",
          label: t("ブルースクリーンを表示（ジョーク）"),
          detail: t("イースターエッグ"),
          run: () => {
            showFakeCrash("bsod");
            onClose();
          },
        });
      }
      if (ql === "kernel panic" || ql === "panic" || "カーネルパニック".includes(q)) {
        out.push({
          kind: "action",
          key: "action:panic",
          label: t("カーネルパニックを表示（ジョーク）"),
          detail: t("イースターエッグ"),
          run: () => {
            showFakeCrash("panic");
            onClose();
          },
        });
      }
      if ("widget".includes(ql) || "ウィジェット".includes(q) || ql === "w") {
        const on = getSettings().desktopWidgets;
        out.push({
          kind: "action",
          key: "action:widgets",
          label: on
            ? t("デスクトップウィジェットを非表示にする")
            : t("デスクトップウィジェットを表示する"),
          detail: t("シェルの操作"),
          run: () => {
            updateSettings({ desktopWidgets: !getSettings().desktopWidgets });
            onClose();
          },
        });
      }
    }
    return out;
  }, [query, wm, installed, onClose, modePresets, indexTick, supporterUnlocked, devMode, routines]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-idx="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = items[selected];
      if (it) {
        // Activity analytics: only that a search was executed + its kind (never the query text).
        if (query.trim()) trackSpotlightSearch(it.kind || "action");
        it.run();
      } else if (query.trim()) {
        // Search with no result (kind "none" only — still never the query text).
        trackSpotlightSearch("none");
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9900] flex items-start justify-center bg-slate-950/45 px-4 pt-[14vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t("検索")}
    >
      <div className="shell-overlay-in w-full max-w-xl overflow-hidden rounded-2xl bg-slate-900/95 text-slate-100 shadow-2xl ring-1 ring-white/20 backdrop-blur-xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <span aria-hidden className="text-lg"><LucideGlyph name="search" size={18} /></span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("アプリ・メモ・ファイル・設定を検索、計算、URL入力")}
            className="w-full bg-transparent text-base text-slate-50 placeholder:text-slate-400 focus:outline-none"
            aria-label={t("検索")}
          />
          {voiceSupported && (
            <button
              type="button"
              onClick={toggleDictation}
              aria-pressed={listening}
              aria-label={t("声で探す")}
              title={t("声で探す")}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
                listening
                  ? "bg-rose-600 text-white"
                  : "bg-white/10 text-slate-200 hover:bg-white/20"
              }`}
            >
              <LucideGlyph name="mic" size={16} />
            </button>
          )}
          <kbd className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-slate-300">Esc</kbd>
        </div>
        {(listening || voiceNote || !voiceSupported) && (
          <p className="border-b border-white/10 px-4 py-2 text-xs leading-relaxed text-slate-300" role="status">
            {listening
              ? t("聞き取り中です… 話しかけてください（もう一度押すと止まります）")
              : voiceNote ||
                t("このブラウザは音声入力に対応していないため、声で探すは使えません。文字入力はそのまま使えます。")}
          </p>
        )}
        <div ref={listRef} className="max-h-[50vh] overflow-y-auto py-1.5">
          {items.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-slate-400">
              {query.trim()
                ? t("一致する結果がありません")
                : t("開いているウィンドウはありません。アプリ名を入力して検索できます")}
            </p>
          )}
          {items.map((item, i) => (
            <button
              key={item.key}
              data-idx={i}
              className={`flex w-full items-center gap-3 px-4 py-2 text-left transition-colors ${
                i === selected ? "bg-sky-600/80 text-white" : "hover:bg-white/10"
              }`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => {
                if (query.trim()) trackSpotlightSearch(item.kind || "action");
                item.run();
              }}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                {item.kind === "app" || item.kind === "store" ? (
                  <AppIcon appId={item.app.id} size={28} />
                ) : item.kind === "window" ? (
                  <NamedIcon name={item.icon} size={20} />
                ) : item.kind === "calc" ? (
                  <LucideGlyph name="calculator" size={20} />
                ) : item.kind === "url" ? (
                  <LucideGlyph name="globe" size={20} />
                ) : item.kind === "setting" ? (
                  <LucideGlyph name="settings" size={20} />
                ) : item.kind === "note" ? (
                  <LucideGlyph name="notebook-pen" size={20} />
                ) : item.kind === "todo" ? (
                  <LucideGlyph name="check" size={20} />
                ) : item.kind === "file" ? (
                  <LucideGlyph name="file-text" size={20} />
                ) : item.kind === "history" ? (
                  <LucideGlyph name="history" size={20} />
                ) : item.kind === "event" ? (
                  <LucideGlyph name="calendar-days" size={20} />
                ) : item.kind === "command" ? (
                  <LucideGlyph name="keyboard" size={20} />
                ) : (
                  <LucideGlyph name="puzzle" size={20} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.label}</span>
                <span
                  className={`block truncate text-xs ${
                    i === selected ? "text-sky-100" : "text-slate-400"
                  }`}
                >
                  {item.detail}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="border-t border-white/10 px-4 py-2 text-[11px] text-slate-400">
          {query.trim().startsWith(">")
            ? t("コマンドモード：theme / skin / wallpaper / timer / lock / translate / open")
            : t("↑↓で選択、Enterで実行、Escで閉じる")}
        </div>
      </div>
    </div>
  );
}
