import { useEffect, useMemo, useRef, useState } from "react";
import { APPS, appTitle, genreOf, SEARCH_ALIASES } from "./registry";
import { useWindowManager } from "../wm/WindowManager";
import {
  colorSchemeOf,
  getSettings,
  shellThemeOf,
  updateSettings,
  WALLPAPERS,
  type OsSettings,
  type ShellTheme,
} from "../lib/settings";
import {
  buildConciergeIndex,
  parseConciergeRequest,
  THEME_NAMES,
  type ConciergeDataInfo,
} from "../lib/concierge";
import {
  CONCIERGE_REQUEST_EVENT,
  takeConciergeRequest,
} from "../lib/conciergeRequest";
import { loadInstalledApps } from "../lib/installedApps";
import { getBatteryState, subscribeBattery } from "../lib/power";
import { loadRoutines, requestRunRoutine } from "../lib/routines";
import {
  setPendingSettingsConcept,
  setPendingStoreDetail,
} from "../lib/storeIntent";
import { shareToNotepad } from "../lib/share";
import { WHATS_NEW } from "./whatsnew";
import { lockNow } from "../lib/users";
import { dispatchOsAction, parseOsCommand } from "../lib/osActions";
import { t } from "../lib/i18n";
import { I18nText } from "../components/I18nText";
import { trackAiPrompt } from "../lib/activityAnalytics";

/* ---- live data readers for the parser's question intents ----
 * Each reader goes straight to the owning app's store (the same
 * keys the apps themselves use) and returns undefined when the
 * data cannot be read, so the parser answers honestly instead
 * of inventing values. */

interface TodoShape {
  text?: string;
  done?: boolean;
}

function readTodoData(): Pick<ConciergeDataInfo, "todoOpenCount" | "todoTop"> {
  try {
    const raw = localStorage.getItem("webos.todo.items");
    if (!raw) return { todoOpenCount: 0, todoTop: [] };
    const parsed = JSON.parse(raw) as TodoShape[];
    if (!Array.isArray(parsed)) return {};
    const open = parsed.filter((x) => x && !x.done && typeof x.text === "string");
    return {
      todoOpenCount: open.length,
      todoTop: open.map((x) => x.text as string),
    };
  } catch {
    return {};
  }
}

function readTodayEvents(): string[] | undefined {
  try {
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const out: string[] = [];
    const raw = localStorage.getItem("webos.calendar.v1");
    if (raw) {
      const map = JSON.parse(raw) as Record<string, unknown>;
      const v = map?.[key];
      if (typeof v === "string") {
        if (v.trim()) out.push(v);
      } else if (Array.isArray(v)) {
        for (const item of v) {
          const it = item as { time?: unknown; text?: unknown };
          if (it && typeof it.text === "string") {
            out.push(typeof it.time === "string" && it.time ? `${it.time} ${it.text}` : it.text);
          }
        }
      }
    }
    const rawRules = localStorage.getItem("webos.calendar.recurring.v1");
    if (rawRules) {
      const rules = JSON.parse(rawRules) as {
        kind?: string;
        weekday?: number;
        day?: number;
        time?: string;
        text?: string;
      }[];
      if (Array.isArray(rules)) {
        for (const r of rules) {
          const hit =
            (r.kind === "weekly" && r.weekday === now.getDay()) ||
            (r.kind === "monthly" && r.day === now.getDate());
          if (hit && typeof r.text === "string") {
            out.push(r.time ? `${r.time} ${r.text}` : r.text);
          }
        }
      }
    }
    return out;
  } catch {
    return undefined;
  }
}

/**
 * AIコンシェルジュ (offline AI assistant, reviews #8/#9 design).
 *
 * Ask in natural language and the OS actually does it: open and
 * close apps, switch the theme or wallpaper, flip settings, lock
 * the screen, answer simple calculations and the time. The
 * understanding layer is the local intent engine in lib/concierge
 * (a pure parser that runs fully offline and understands clipped
 * app names like エアドロ plus a wide range of phrasings); this
 * component only executes the structured action it returns, so a
 * WebLLM backend can take over the parsing later without changing
 * the action layer.
 *
 * Safety (per the design memo): the action allowlist contains
 * only reversible operations — open/close windows, change
 * appearance and settings, lock. Nothing destructive (delete /
 * reset / send) is offered at all, so no confirmation step is
 * needed for what IS offered.
 */

interface Msg {
  role: "user" | "ai";
  text: string;
}

const GREETING_KEY =
  "こんにちは！ OSのことなら何でもお聞きください。アプリを開いたり閉じたり、テーマや壁紙を変えたり、設定を切り替えたり、計算したりできます（オフラインで動きます）。「メモ帳に書いて: 〇〇」「ブラウザで example.com」「テーマ macOS」「スキン サイバー」のような頼み方もできます。";

export default function AiConciergeApp() {
  const wm = useWindowManager();
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "ai", text: t(GREETING_KEY) }]);
  const [input, setInput] = useState("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The parser's view of the app catalog: display titles plus the
  // shared SEARCH_ALIASES dictionary (which carries the clipped /
  // katakana spoken names like エアドロ).
  const conciergeIndex = useMemo(
    () =>
      buildConciergeIndex(
        APPS.map((a) => ({
          id: a.id,
          title: a.title,
          localizedTitle: appTitle(a),
          aliases: SEARCH_ALIASES[a.id],
        })),
      ),
    [],
  );

  // Copy one message to the clipboard (with a fallback for contexts
  // where the async clipboard API is unavailable).
  const copyMsg = async (idx: number, text: string) => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedIdx(idx);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopiedIdx(null), 1600);
    }
  };

  // Clear the conversation back to the greeting (two-step inline
  // confirmation so a stray tap cannot wipe the history).
  const clearConversation = () => {
    setMsgs([{ role: "ai", text: t(GREETING_KEY) }]);
    setInput("");
    setCopiedIdx(null);
    setConfirmClear(false);
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [msgs]);

  const reply = (text: string) => setMsgs((m) => [...m, { role: "ai", text }]);

  const titleOf = (id: string): string => {
    const app = APPS.find((a) => a.id === id);
    return app ? appTitle(app) : id;
  };

  const openAppSilent = (id: string): boolean => {
    const app = APPS.find((a) => a.id === id);
    if (!app) return false;
    wm.openWindow(app.id, appTitle(app), app.icon);
    return true;
  };

  const windowOf = (appId: string) => wm.windows.find((w) => w.appId === appId);

  // Battery / storage are async browser APIs: keep the last
  // known values in refs (refreshed on mount and on every run)
  // so the parser can answer synchronously, and stays honest
  // (undefined) when the browser exposes neither.
  const batteryRef = useRef<{ pct: number; charging: boolean } | null>(null);
  const storageRef = useRef<{ freePct: number } | null>(null);
  useEffect(() => {
    let alive = true;
    // Battery comes from the shared subscription in lib/power
    // (2026-12-18, A-2) instead of a private getBattery fetch.
    const syncBattery = () => {
      const b = getBatteryState();
      batteryRef.current = b
        ? { pct: Math.round(b.level * 100), charging: b.charging }
        : null;
    };
    syncBattery();
    const unsubBattery = subscribeBattery(syncBattery);
    if (navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          if (!alive) return;
          if (typeof est.quota === "number" && est.quota > 0 && typeof est.usage === "number") {
            storageRef.current = {
              freePct: Math.max(0, Math.round((1 - est.usage / est.quota) * 100)),
            };
          }
        })
        .catch(() => {
          /* storage estimate unavailable */
        });
    }
    return () => {
      alive = false;
      unsubBattery();
    };
  }, []);

  const genres = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const a of APPS) {
      const g = genreOf(a.id);
      (out[g] ??= []).push(a.id);
    }
    return out;
  }, []);

  const run = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    // Activity analytics: count the request only (never the prompt text).
    trackAiPrompt("concierge");
    setMsgs((m) => [...m, { role: "user", text }]);

    // OS action bus (2026-12-28): note / URL / theme / skin / app
    // commands go through lib/osActions, executed by the Desktop host.
    const osCmd = parseOsCommand(text);
    if (osCmd) {
      dispatchOsAction(osCmd.action);
      reply(osCmd.reply);
      return;
    }

    const settings = getSettings();
    const themeId = shellThemeOf(settings);
    const schemeSetting = colorSchemeOf(settings);
    const effectiveScheme: "dark" | "light" =
      schemeSetting === "dark" ||
      (schemeSetting === "system" &&
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches)
        ? "dark"
        : "light";
    const wallpaperName = settings.wallpaperImage
      ? t("カスタム画像")
      : (WALLPAPERS.find((w) => w.id === settings.wallpaperId)?.name ??
        settings.wallpaperId);
    const todo = readTodoData();
    const nav = navigator as unknown as { deviceMemory?: number };

    const result = parseConciergeRequest(text, {
      index: conciergeIndex,
      titleOf,
      openAppIds: wm.windows.map((w) => w.appId),
      minimizedAppIds: wm.windows.filter((w) => w.minimized).map((w) => w.appId),
      fontScale: settings.fontScale,
      // aiconcierge itself is a built-in the shell can always
      // open (the desktop widget launches it directly), even
      // though it is not part of the store install set — without
      // this the concierge would claim ITSELF is not installed.
      installedAppIds: [...loadInstalledApps(), "aiconcierge"],
      state: {
        themeId,
        themeName: THEME_NAMES[themeId] ?? themeId,
        wallpaperId: settings.wallpaperId,
        wallpaperName,
        colorScheme: effectiveScheme,
      },
      self: {
        releaseLabel: WHATS_NEW.release,
        appCount: APPS.length,
        cores: navigator.hardwareConcurrency || undefined,
        memoryGB: typeof nav.deviceMemory === "number" ? nav.deviceMemory : undefined,
        screen: `${window.screen.width}×${window.screen.height}`,
        language: navigator.language,
        online: navigator.onLine,
      },
      data: {
        ...todo,
        todayEvents: readTodayEvents(),
        batteryPct: batteryRef.current?.pct,
        batteryCharging: batteryRef.current?.charging,
        storageFreePct: storageRef.current?.freePct,
      },
      genres,
      routines: loadRoutines().map((r) => ({ id: r.id, name: r.name })),
    });

    // Execute the structured action, then post the reply.
    const act = result.action;
    let replyOverride: string | null = null;
    switch (act.kind) {
      case "open":
        openAppSilent(act.appId);
        break;
      case "openMany":
        for (const id of act.appIds) openAppSilent(id);
        if (act.storeAppId) {
          setPendingStoreDetail(act.storeAppId);
          openAppSilent("appstore");
        }
        break;
      case "openStore":
        setPendingStoreDetail(act.appId);
        openAppSilent("appstore");
        break;
      case "openSettings":
        if (act.concept) setPendingSettingsConcept(act.concept);
        openAppSilent("settings");
        break;
      case "minimizeAll":
        for (const w of wm.windows) {
          if (w.appId !== "aiconcierge" && !w.minimized) wm.minimizeWindow(w.id);
        }
        break;
      case "restoreAll":
        for (const w of wm.windows) {
          if (w.minimized) wm.focusWindow(w.id);
        }
        break;
      case "addTodo": {
        try {
          const rawItems = localStorage.getItem("webos.todo.items");
          const items = rawItems ? (JSON.parse(rawItems) as unknown[]) : [];
          const list = Array.isArray(items) ? items : [];
          list.push({
            id: Date.now(),
            text: act.text,
            done: false,
            createdAt: new Date().toISOString(),
          });
          localStorage.setItem("webos.todo.items", JSON.stringify(list));
        } catch {
          replyOverride = t("やることへの追加に失敗しました");
        }
        break;
      }
      case "note":
        shareToNotepad({ title: t("AIコンシェルジュ"), text: act.text });
        break;
      case "close": {
        const w = windowOf(act.appId);
        if (w) wm.closeWindow(w.id);
        break;
      }
      case "closeAll":
        for (const w of wm.windows) {
          if (w.appId !== "aiconcierge") wm.closeWindow(w.id);
        }
        break;
      case "minimize": {
        const w = windowOf(act.appId);
        if (w) wm.minimizeWindow(w.id);
        break;
      }
      case "maximize": {
        const w = windowOf(act.appId);
        if (w && !w.maximized) wm.toggleMaximize(w.id);
        break;
      }
      case "focus": {
        const w = windowOf(act.appId);
        if (w) wm.focusWindow(w.id);
        break;
      }
      case "theme":
        updateSettings({ shellTheme: act.theme as ShellTheme });
        break;
      case "wallpaper":
        updateSettings({ wallpaperId: act.wallpaperId, wallpaperImage: undefined });
        break;
      case "setting":
        updateSettings(act.patch as Partial<OsSettings>);
        break;
      case "lock":
        setTimeout(() => lockNow(), 600);
        break;
      case "routine":
        // The Desktop-side routine engine executes the steps.
        if (!requestRunRoutine(act.routineId, "manual")) {
          replyOverride = t("ルーチンが見つかりませんでした");
        }
        break;
      case "none":
        break;
    }
    reply(replyOverride ?? t(result.reply, result.params));
  };

  // Desktop-widget hand-off: a request typed into the desktop
  // concierge widget is stashed before this app is opened, so
  // run it once on mount; while the app stays open, further
  // widget requests arrive through the live event. The stash is
  // consumed exactly once either way (lib/conciergeRequest).
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const stashed = takeConciergeRequest();
    if (stashed) runRef.current(stashed);
    const onEvent = () => {
      const text = takeConciergeRequest();
      if (text) runRef.current(text);
    };
    window.addEventListener(CONCIERGE_REQUEST_EVENT, onEvent);
    return () => window.removeEventListener(CONCIERGE_REQUEST_EVENT, onEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chips = [
    t("エアドロを開いて"),
    t("Linuxを開いて"),
    t("テーマをmacOSに変えて"),
    t("壁紙を夕焼けに"),
    t("夜間モードをつけて"),
    t("タイマーを開いて"),
    t("123×45は？"),
    t("今何時？"),
    t("ロックして"),
  ];

  return (
    <div className="flex h-full flex-col bg-slate-100 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="text-sm font-bold">{t("🪄 AIコンシェルジュ")}</h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {t("頼むと OS が実際に動きます。理解は端末内のルールエンジン（オフライン）です。")}
          </p>
        </div>
        {msgs.length > 1 &&
          (confirmClear ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("会話を消しますか？")}</span>
              <button
                onClick={clearConversation}
                className="rounded-full bg-rose-500 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-rose-400"
              >
                {t("消す")}
              </button>
              <button
                onClick={() => setConfirmClear(false)}
                className="rounded-full bg-white px-2.5 py-1 text-xs ring-1 ring-slate-300 transition hover:bg-slate-50 dark:bg-slate-900 dark:ring-slate-700"
              >
                {t("やめる")}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmClear(true)}
              className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs ring-1 ring-slate-300 transition hover:bg-slate-50 dark:bg-slate-900 dark:ring-slate-700"
            >
              {t("会話をクリア")}
            </button>
          ))}
      </header>
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                m.role === "user"
                  ? "bg-sky-500 text-white"
                  : "bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"
              }`}
            >
              {m.text}
            </div>
            <button
              onClick={() => void copyMsg(i, m.text)}
              aria-label={t("このメッセージをコピー")}
              className="mt-0.5 px-1 text-[11px] text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-300"
            >
              {copiedIdx === i ? <I18nText jp={"コピーしました"} iconPos="pre" /> : t("コピー")}
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 px-4 pb-2">
        {chips.map((c) => (
          <button
            key={c}
            onClick={() => run(c)}
            className="rounded-full bg-white px-2.5 py-1 text-xs ring-1 ring-slate-300 transition hover:bg-slate-50 dark:bg-slate-900 dark:ring-slate-700"
          >
            {c}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
        onSubmit={(e) => {
          e.preventDefault();
          run(input);
          setInput("");
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("やりたいことを書いてください")}
          className="min-w-0 flex-1 rounded-full bg-white px-4 py-2 text-sm outline-none ring-1 ring-slate-300 focus:ring-sky-400 dark:bg-slate-900 dark:ring-slate-700"
        />
        <button
          type="submit"
          className="rounded-full bg-sky-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-sky-400"
        >
          {t("頼む")}
        </button>
      </form>
    </div>
  );
}
