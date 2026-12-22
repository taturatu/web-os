import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { ensureGate, getGateEndpoints } from "../lib/proxyGate";
import { getHostWispEndpoints } from "../lib/proxyBridge";
import {
  attachLinuxChannel,
  LINUX_HOST_URL,
  LINUX_UPLOAD_EVENT,
  makeLinuxNonce,
  takeLinuxUploads,
  type LinuxChannel,
  type LinuxHostStatus,
} from "../lib/linuxBridge";
import { t } from "../lib/i18n";
import { getRxToken } from "../lib/rx";
import { useIsMobile } from "../lib/useIsMobile";
import { getSoftKeyboardState, useSoftKeyboardInset } from "../lib/softKeyboard";
import "./i18n/LinuxApp";
import "../lib/i18n/wave6";
/**
 * Linux app: a REAL Linux kernel in the browser, via unkernel
 * (2026-12-04; replaces the v86 x86 emulator).
 *
 * unkernel compiles the genuine Linux kernel (7.x) to WebAssembly
 * and JIT-executes aarch64 userland, so unmodified Debian / Alpine
 * binaries run — apt / apk included. The kernel, the distro images,
 * the persistent disk and the terminal itself live on the isolated
 * linux host page (proxy origin, linux-host.html; see
 * lib/linuxBridge.ts and src/linux-host/main.ts): the shell only
 * sends settings at init and shows boot status. That keeps the
 * shell SPA free of COOP/COEP changes, and the host runs the kernel
 * inline (page thread), which is the mode that accepts the custom
 * BlockDevice the split distro images need (Pages' 25 MiB file
 * limit vs the 78 MB Debian image).
 *
 * Guests:
 *  - Debian 13 (default): apt and the full Debian package archive.
 *    First boot downloads ~78 MB once; the image parts are cached
 *    by the browser and the guest's changes persist on the on-device
 *    data disk, so later boots are fast and files survive restarts.
 *  - Alpine Linux (lightweight option): a ~4 MB image, apk package
 *    manager, fastest boot.
 * Per-distro state lives under /data/distros/<name>/ on the shared
 * data disk, so switching distros does not erase the other one.
 *
 * Networking goes over the same gate-kept Wisp route as the browser
 * proxy (endpoints supplied at init; the host mints its own gate
 * token). Persistence is the host origin's IndexedDB — partitioned
 * per shell origin, so each Web OS flavor has its own disk.
 *
 * This app is NOT the Terminal app: that one is a fake shell inside
 * Web OS; this one is an actual Linux system.
 */

type DistroId = "debian" | "alpine";

const DISTRO_KEY = "webos.linux.distro";
const MEMORY_KEY = "webos.linux.memoryMiB";
const NETWORK_KEY = "webos.linux.network";
const DESKTOP_KEY = "webos.linux.desktop";
const EATMYDATA_KEY = "webos.linux.eatmydata";
/** Wave 6: the two lower bars (disk backup/restore + special keys)
 *  collapse behind a toolbar toggle. Default CLOSED; the choice
 *  persists. On phone widths the special-key bar still auto-shows
 *  (the on-screen keyboard lacks those keys), regardless of this. */
const BARS_KEY = "webos.linux.barsOpen";

const DISTROS: { id: DistroId; label: string; blurb: string }[] = [
  {
    id: "debian",
    label: "Debian 13",
    blurb: "apt が使えてパッケージが豊富な標準版です。初回のみ約78MBをダウンロードします（ダウンロード後は端末内に保持され、次回からは速く起動します）。",
  },
  {
    id: "alpine",
    label: "Alpine Linux（軽量）",
    blurb: "約4MBと小さく起動が速い軽量版です。パッケージ管理は apk です。",
  },
];

const MEMORY_OPTIONS = [512, 1024, 2048, 4096];

const CPU_KEY = "webos.linux.cpus";
const CPU_OPTIONS = [1, 2, 4];

// Wave 3: desktop resolution presets. The chosen size is sent at
// init, so a fresh desktop boot runs the guest framebuffer at
// exactly this resolution (real resolution, not a display scale);
// changing it while the desktop is already up is handed to the
// kernel by the host but only takes effect at the next desktop
// start (the host says so in its reply, shown in the Wave 3 bar).
const RES_KEY = "webos.linux.resolution";
const RES_PRESETS: { id: string; width: number; height: number }[] = [
  { id: "800x600", width: 800, height: 600 },
  { id: "1024x640", width: 1024, height: 640 },
  { id: "1280x720", width: 1280, height: 720 },
];

/** Wave 3: one dropped file's hard size cap (the host enforces it too). */
const UPLOAD_MAX_BYTES = 32 * 1024 * 1024;

/** Ctrl-combo letters offered while the keybar's Ctrl is armed. */
const CTRL_LETTERS = ["C", "D", "Z", "L", "A", "E", "U", "K", "W", "R", "T"];

// Cap on the setup log kept in the app (chars). The desktop's
// first-time setup produces a few thousand apt / dpkg lines; this
// keeps roughly the most recent ~1,500 lines so the panel stays
// light no matter how long the setup runs.
const SETUP_LOG_MAX = 96 * 1024;

function stripAnsi(s: string): string {
  // apt / dpkg write plain text when redirected to a file, but strip
  // CSI / OSC escapes defensively so nothing renders as garbage.
  return s
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "");
}

function loadDistro(): DistroId {
  try {
    return localStorage.getItem(DISTRO_KEY) === "alpine" ? "alpine" : "debian";
  } catch {
    return "debian";
  }
}
function loadMemory(): number {
  try {
    const n = Number(localStorage.getItem(MEMORY_KEY));
    return MEMORY_OPTIONS.includes(n) ? n : 1024;
  } catch {
    return 1024;
  }
}
function loadCpus(): number {
  try {
    const n = Number(localStorage.getItem(CPU_KEY));
    return CPU_OPTIONS.includes(n) ? n : 1;
  } catch {
    return 1;
  }
}
function loadNetwork(): boolean {
  try {
    return localStorage.getItem(NETWORK_KEY) !== "0";
  } catch {
    return true;
  }
}
function loadDesktop(): boolean {
  try {
    return localStorage.getItem(DESKTOP_KEY) === "1";
  } catch {
    return false;
  }
}
function loadResolution(): { width: number; height: number } {
  try {
    const id = localStorage.getItem(RES_KEY);
    return RES_PRESETS.find((p) => p.id === id) ?? RES_PRESETS[1];
  } catch {
    return RES_PRESETS[1];
  }
}
/**
 * Pre-boot OOM guard (Wave 7, review #4/#5): the guest's Wasm memory
 * plus the browser's own footprint can OOM-kill the whole tab on
 * low-memory devices when the configured guest RAM exceeds what the
 * device can spare, or when SMP is requested on a ~2 GB device.
 * Returns the device bucket and the recommended cap when the current
 * settings look risky; null when fine or unmeasurable
 * (navigator.deviceMemory is Chromium-only, coarse buckets).
 */
function oomRisk(memMiB: number, cpuCount: number): { gb: number; rec: number } | null {
  const gb = (navigator as { deviceMemory?: number }).deviceMemory;
  if (!gb) return null;
  const rec = gb <= 4 ? 1024 : gb <= 8 ? 2048 : 4096;
  if (memMiB > rec) return { gb, rec };
  if (gb <= 2 && cpuCount > 1) return { gb, rec };
  return null;
}

function loadBarsOpen(): boolean {
  try {
    return localStorage.getItem(BARS_KEY) === "1";
  } catch {
    return false;
  }
}
function loadEatmydata(): boolean {
  // Opt-in, default OFF: disabling fsync is a deliberate speed /
  // safety tradeoff, so it is never on unless the user chose it.
  try {
    return localStorage.getItem(EATMYDATA_KEY) === "1";
  } catch {
    return false;
  }
}
function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode etc. — settings just don't persist */
  }
}

/**
 * Wave 2.5 launcher tiles. The ids are the host's fixed catalog
 * keys (src/linux-host/main.ts WLAND_APPS) — the bridge carries
 * only these ids, never a command line.
 */
const WLAND_LAUNCHER: Array<{ id: string; label: string }> = [
  { id: "foot", label: "Foot" },
  { id: "chromium", label: "Chromium" },
  { id: "firefox", label: "Firefox" },
  { id: "nautilus", label: "Nautilus" },
  { id: "gimp", label: "GIMP" },
  { id: "texteditor", label: "テキストエディター" },
];

export default function LinuxApp() {
  // Open to everyone (2026-12-12, owner decision): the former
  // lib/rx launch gate was removed, so the Linux host mounts for
  // any user. A held rx token is still mirrored into the host
  // init (see sendInit) for the host's own route-level gate
  // issuance — that is relay route policy, not an app gate.
  const [distro, setDistro] = useState<DistroId>(loadDistro);
  const [memoryMiB, setMemoryMiB] = useState<number>(loadMemory);
  const [cpus, setCpus] = useState<number>(loadCpus);
  const [network, setNetwork] = useState<boolean>(loadNetwork);
  const [desktop, setDesktop] = useState<boolean>(loadDesktop);
  const [eatmydata, setEatmydata] = useState<boolean>(loadEatmydata);
  // Wave 3 state: resolution preset, sticky keybar modifiers,
  // file/backup feedback line, drag-over highlight, restore arm.
  const [barsOpen, setBarsOpen] = useState<boolean>(loadBarsOpen);
  const isMobile = useIsMobile();
  const [resolution, setResolutionState] = useState(loadResolution);
  const [ctrlArmed, setCtrlArmed] = useState(false);
  const [altArmed, setAltArmed] = useState(false);
  const [wave3Msg, setWave3Msg] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [restoreArmed, setRestoreArmed] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [view, setView] = useState<"terminal" | "desktop" | "apps">("terminal");
  // Wave 2.5: number of live wland app windows (host-reported).
  const [wlandCount, setWlandCount] = useState(0);
  const [phase, setPhase] = useState<"settings" | "running">("settings");
  const [status, setStatus] = useState<LinuxHostStatus | null>(null);
  const [setupLog, setSetupLog] = useState("");
  const [logOpen, setLogOpen] = useState(true);
  const logScrollRef = useRef<HTMLDivElement | null>(null);
  const logStickRef = useRef(true);
  const [resetState, setResetState] = useState<"idle" | "confirm" | "done">("idle");
  const [mount, setMount] = useState(() => ({ key: 0, nonce: makeLinuxNonce() }));
  // SMP boots pin the gate token at boot time (see linux-host's
  // bootSmpKernel), so new network connections start failing ~30
  // minutes in. Track the boot session to warn at the 25-minute
  // mark instead of letting the user discover it from dead apt runs.
  const [smpNetWarn, setSmpNetWarn] = useState(false);
  const bootSessionRef = useRef<{ at: number; cpus: number } | null>(null);
  // Pre-boot OOM guard state (Wave 7): non-null while the warning
  // banner waits for the user's choice; the override ref remembers
  // a "boot anyway" decision for this mount so the guard fires once.
  const [oomWarn, setOomWarn] = useState<{ gb: number; rec: number } | null>(null);
  const oomOverrideRef = useRef(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const channelRef = useRef<LinuxChannel | null>(null);
  // Uploads queued by other apps (Wave 9, lib/localFs via
  // lib/linuxBridge): flush them through the live channel when
  // the queue event arrives, and again when the guest has booted
  // (the channel alone cannot accept files before that).
  const flushQueuedUploads = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    for (const up of takeLinuxUploads()) {
      if (up.data.byteLength > UPLOAD_MAX_BYTES) {
        setWave3Msg(t("「{name}」が大きすぎます（1ファイル上限 32 MB）", { name: up.name }));
        continue;
      }
      channel.postUploadFile(up.name, up.data);
      setWave3Msg(t("「{name}」を転送しています…", { name: up.name }));
    }
  }, []);
  useEffect(() => {
    const onQueued = () => flushQueuedUploads();
    window.addEventListener(LINUX_UPLOAD_EVENT, onQueued);
    return () => window.removeEventListener(LINUX_UPLOAD_EVENT, onQueued);
  }, [flushQueuedUploads]);
  const loadedRef = useRef(false);
  const bootWantedRef = useRef(false);
  const resetWantedRef = useRef(false);
  const settingsRef = useRef({ distro, memoryMiB, cpus, network, desktop, eatmydata, resolution });
  settingsRef.current = { distro, memoryMiB, cpus, network, desktop, eatmydata, resolution };

  const sendInit = useCallback(async () => {
    const channel = channelRef.current;
    if (!channel) return;
    const { distro: d, memoryMiB: mem, cpus: cpuCount, network: netOn, desktop: deskOn, eatmydata: eatOn, resolution: res } = settingsRef.current;
    let endpoints: string[] = [];
    let imgBase: string | null = null;
    try {
      // The gate session also carries the Linux image base
      // (endpoints map), which the SMP boot needs even when the
      // guest network toggle is off — so issuance runs either way.
      await ensureGate();
      imgBase = getGateEndpoints()?.linuxImg ?? null;
      if (netOn) {
        const { primary, fallback } = getHostWispEndpoints();
        endpoints = [...new Set([primary.url, fallback.url].filter((u) => u.length > 0))];
      }
    } catch {
      /* gate unreachable — the host boots without networking,
       * and falls back to the inline boot for the distro image */
    }
    channel.postInit({
      distro: d,
      memoryMiB: mem,
      cpus: cpuCount,
      network: netOn,
      endpoints,
      imgBase,
      // Mirror the entitlement into the host origin so the host's
      // own gate issuance presents the claim (route-level policy).
      rxToken: getRxToken(),
      desktop: deskOn && d === "debian",
      eatmydata: eatOn && d === "debian",
      resolution: res,
    });
  }, []);

  // (Re)attach the channel whenever the iframe is (re)mounted.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    loadedRef.current = false;
    const channel = attachLinuxChannel(iframe, mount.nonce, (s) => {
      // Wave 3 results (keybar side effects, disk backup / restore,
      // package list, file uploads, resolution) are shown on the
      // Wave 3 bar's own line, not as boot status.
      if (s.stage === "wland-windows") {
        // Wave 2.5: live count of wland app windows in the host.
        const n = Number.parseInt(s.text, 10);
        setWlandCount(Number.isFinite(n) ? n : 0);
        return;
      }
      if (
        s.stage === "disk-exporting" ||
        s.stage === "disk-exported" ||
        s.stage === "disk-importing" ||
        s.stage === "disk-imported" ||
        s.stage === "disk-error" ||
        s.stage === "packages-exported" ||
        s.stage === "upload-done" ||
        s.stage === "upload-error" ||
        s.stage === "wland-app" ||
        s.stage === "resolution"
      ) {
        if (s.text) setWave3Msg(s.text);
        if (s.stage === "disk-imported") {
          // The host stopped the VM to replace the disk; the next
          // boot (from settings) runs on the restored disk.
          bootWantedRef.current = false;
          bootSessionRef.current = null;
          setSmpNetWarn(false);
          setStatus(null);
          setPhase("settings");
        }
        return;
      }
      if (s.stage === "view") {
        if (s.view === "desktop" || s.view === "terminal" || s.view === "apps") setView(s.view);
        return;
      }
      if (s.stage === "setup-log") {
        // Live chunks of the guest's real desktop-setup log (apt /
        // dpkg output), streamed by the host during the first-time
        // setup. A "reset" note starts a fresh buffer (new or
        // resumed run); anything else appends.
        if (s.note === "reset") {
          setSetupLog("");
        } else if (s.text) {
          const chunk = stripAnsi(s.text);
          setSetupLog((prev) => {
            let next = prev + chunk;
            if (next.length > SETUP_LOG_MAX) {
              const cut = next.indexOf("\n", next.length - SETUP_LOG_MAX);
              next = cut >= 0 ? next.slice(cut + 1) : next.slice(next.length - SETUP_LOG_MAX);
            }
            return next;
          });
        }
        return;
      }
      setStatus(s);
      if (s.stage === "reset-done") setResetState("done");
      // Wave 9: files other apps queued for ~/Downloads can only
      // be accepted once the guest is actually up.
      if (s.stage === "booted") flushQueuedUploads();
    });
    channelRef.current = channel;
    return () => {
      channel.postStop();
      channel.detach();
      if (channelRef.current === channel) channelRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mount]);

  const handleLoad = useCallback(() => {
    loadedRef.current = true;
    if (resetWantedRef.current) {
      resetWantedRef.current = false;
      channelRef.current?.postResetDisk();
    } else if (bootWantedRef.current) {
      void sendInit();
    }
  }, [sendInit]);

  const startBoot = useCallback(() => {
    // OOM guard (Wave 7): on a low-memory device, risky settings
    // stop here with a warning banner instead of booting into a
    // likely tab crash. "Boot anyway" is remembered for this mount.
    if (!oomOverrideRef.current) {
      const risk = oomRisk(settingsRef.current.memoryMiB, settingsRef.current.cpus);
      if (risk) {
        setOomWarn(risk);
        return;
      }
    }
    setOomWarn(null);
    setStatus(null);
    setSetupLog("");
    setWave3Msg("");
    setCtrlArmed(false);
    setAltArmed(false);
    setResetState("idle");
    setPhase("running");
    bootSessionRef.current = { at: Date.now(), cpus: settingsRef.current.cpus };
    setSmpNetWarn(false);
    bootWantedRef.current = true;
    if (loadedRef.current) void sendInit();
  }, [sendInit]);

  const bootWithRecommended = useCallback(() => {
    if (!oomWarn) return;
    const cpuClamp = oomWarn.gb <= 2 ? 1 : settingsRef.current.cpus;
    setMemoryMiB(oomWarn.rec);
    save(MEMORY_KEY, String(oomWarn.rec));
    if (cpuClamp !== settingsRef.current.cpus) {
      setCpus(cpuClamp);
      save(CPU_KEY, String(cpuClamp));
    }
    settingsRef.current = { ...settingsRef.current, memoryMiB: oomWarn.rec, cpus: cpuClamp };
    oomOverrideRef.current = true; // the clamped values ARE the guard's own proposal
    setOomWarn(null);
    startBoot();
  }, [oomWarn, startBoot]);

  const bootAnyway = useCallback(() => {
    oomOverrideRef.current = true;
    setOomWarn(null);
    startBoot();
  }, [startBoot]);

  const restart = useCallback(() => {
    channelRef.current?.postStop();
    setStatus(null);
    setSetupLog("");
    bootSessionRef.current = { at: Date.now(), cpus: settingsRef.current.cpus };
    setSmpNetWarn(false);
    bootWantedRef.current = true;
    setMount((m) => ({ key: m.key + 1, nonce: makeLinuxNonce() }));
  }, []);

  const backToSettings = useCallback(() => {
    channelRef.current?.postStop();
    bootWantedRef.current = false;
    bootSessionRef.current = null;
    setSmpNetWarn(false);
    setStatus(null);
    setSetupLog("");
    setPhase("settings");
  }, []);

  // SMP net-expiry warning: fires once the boot session passes the
  // 25-minute mark (the pinned gate token dies around 30 minutes).
  useEffect(() => {
    if (phase !== "running") return;
    const id = window.setInterval(() => {
      const s = bootSessionRef.current;
      if (s && s.cpus >= 2 && Date.now() - s.at >= 25 * 60 * 1000) setSmpNetWarn(true);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Keep the setup log pinned to the newest lines while the user
  // stays near the bottom; scrolling up to read earlier output
  // stops the pinning until they come back down.
  useEffect(() => {
    const el = logScrollRef.current;
    if (el && logStickRef.current) el.scrollTop = el.scrollHeight;
  }, [setupLog, logOpen]);

  const resetDisk = useCallback(() => {
    setResetState("idle");
    if (loadedRef.current) channelRef.current?.postResetDisk();
    else resetWantedRef.current = true;
  }, []);

  /* ---------------- Wave 3 helpers ---------------- */

  // Keybar: one press goes over the existing bridge channel; the
  // host turns it into a pty sequence (terminal) or an evdev key
  // (desktop). Ctrl / Alt are sticky: they arm on tap and combine
  // with the NEXT keybar press only, then disarm.
  const sendKey = useCallback(
    (code: string) => {
      channelRef.current?.postKey({ code, ctrl: ctrlArmed, alt: altArmed });
      if (ctrlArmed) setCtrlArmed(false);
      if (altArmed) setAltArmed(false);
    },
    [ctrlArmed, altArmed],
  );

  const pasteClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        setWave3Msg(t("クリップボードが空です"));
        return;
      }
      channelRef.current?.postText(text);
    } catch {
      setWave3Msg(t("クリップボードを読めませんでした（ブラウザの許可が必要です）"));
    }
  }, []);

  const applyResolution = useCallback((id: string) => {
    const preset = RES_PRESETS.find((p) => p.id === id) ?? RES_PRESETS[1];
    setResolutionState({ width: preset.width, height: preset.height });
    save(RES_KEY, preset.id);
    // Mid-session changes go to the host right away; the host
    // answers on the Wave 3 line with when it takes effect.
    channelRef.current?.postSetResolution(preset.width, preset.height);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      rootRef.current?.requestFullscreen().catch(() => undefined);
    }
  }, []);

  // Drag & drop host files onto the Linux window: each file is
  // read here and transferred over the bridge; the host sanitizes
  // the name again and streams it into /home/user/Downloads.
  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const channel = channelRef.current;
    if (!channel) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    for (const file of files) {
      if (file.size > UPLOAD_MAX_BYTES) {
        setWave3Msg(t("「{name}」が大きすぎます（1ファイル上限 32 MB）", { name: file.name }));
        continue;
      }
      try {
        const buf = await file.arrayBuffer();
        channel.postUploadFile(file.name, buf);
        setWave3Msg(t("「{name}」を転送しています…", { name: file.name }));
      } catch {
        setWave3Msg(t("「{name}」を読み込めませんでした", { name: file.name }));
      }
    }
  }, []);

  const handleRestoreFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    setRestoreArmed(false);
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      setWave3Msg(t("保存用ディスクを復元しています…"));
      channelRef.current?.postImportDisk(buf);
    } catch {
      setWave3Msg(t("バックアップファイルを読み込めませんでした"));
    }
  }, []);

  // Device-memory guide for the memory picker (Chrome exposes
  // navigator.deviceMemory as a coarse bucket; absent elsewhere).
  const deviceMemoryGB = (navigator as { deviceMemory?: number }).deviceMemory;
  const recommendedMemoryMiB = deviceMemoryGB
    ? deviceMemoryGB <= 4
      ? 1024
      : deviceMemoryGB <= 8
        ? 2048
        : 4096
    : null;

  const distroLabel = DISTROS.find((d) => d.id === distro)?.label ?? distro;
  const booted = status?.stage === "booted" || status?.stage === "desktop-ready";
  const failed =
    status?.stage === "error" || status?.stage === "unsupported" || status?.stage === "exited";
  // The setup log panel shows while the desktop's first-time setup
  // runs, and stays after a setup failure so the user can read what
  // went wrong. It disappears as soon as the boot moves on (the
  // desktop itself follows), so it never blocks the desktop.
  const showSetupLog =
    phase === "running" &&
    (status?.stage === "desktop-setup" ||
      (status?.stage === "desktop-error" && setupLog.length > 0));

  // Software keyboard (Wave 7, lib/softKeyboard): the terminal
  // lives in an iframe whose input raises the phone keyboard. The
  // shell-wide support shrinks #root to the visual viewport, which
  // already covers the full-screen phone shell; a windowed Linux
  // window can still extend below the visible area, so measure
  // the actual overflow of this app's root past the visual
  // viewport's bottom edge and pad exactly that much — the iframe
  // area shrinks, the host page's ResizeObserver refits xterm,
  // and the prompt line lands above the keyboard. When nothing
  // overflows (phone shell, keyboard closed) the pad is 0.
  const kbInset = useSoftKeyboardInset();
  const [kbPad, setKbPad] = useState(0);
  useEffect(() => {
    if (kbInset <= 0) {
      setKbPad(0);
      return;
    }
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const visibleBottom =
      getSoftKeyboardState().visibleHeight +
      (window.visualViewport?.offsetTop ?? 0);
    const overflow = Math.ceil(rect.bottom - visibleBottom);
    setKbPad(Math.max(0, Math.min(kbInset, overflow)));
  }, [kbInset]);

  return (
    <div
      ref={rootRef}
      className="relative flex h-full flex-col bg-slate-950 text-slate-200"
      style={kbPad > 0 ? { paddingBottom: kbPad } : undefined}
    >
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <span className="font-medium">🐧 Linux</span>
        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300">
          {t(distroLabel)}
        </span>
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            phase !== "running"
              ? "bg-slate-600"
              : booted
                ? "bg-emerald-400"
                : failed
                  ? "bg-red-400"
                  : "bg-amber-400"
          }`}
        />
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
          {phase !== "running"
            ? t("停止中")
            : booted
              ? (status?.note ?? (status?.stage === "desktop-ready" ? status.text : t("実行中")))
              : (status?.text ?? t("起動しています…"))}
        </span>
        {smpNetWarn ? (
          <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            {t("あと約5分でネット接続の有効期限が切れます（再起動で更新）")}
          </span>
        ) : null}
        {phase === "running" ? (
          <>
            {distro === "debian" ? (
              <span className="flex overflow-hidden rounded bg-slate-700 text-xs">
                {desktop ? (
                  <button
                    onClick={() => channelRef.current?.postSetView("desktop")}
                    className={`px-3 py-1 ${view === "desktop" ? "bg-orange-600" : "hover:bg-slate-600"}`}
                  >
                    {t("デスクトップ")}
                  </button>
                ) : null}
                <button
                  onClick={() => channelRef.current?.postSetView("terminal")}
                  className={`px-3 py-1 ${view === "terminal" ? "bg-sky-700" : "hover:bg-slate-600"}`}
                >
                  {t("ターミナル")}
                </button>
                <button
                  onClick={() => channelRef.current?.postSetView("apps")}
                  className={`px-3 py-1 ${view === "apps" ? "bg-violet-700" : "hover:bg-slate-600"}`}
                >
                  {t("アプリ")}
                  {wlandCount > 0 ? ` (${wlandCount})` : ""}
                </button>
              </span>
            ) : null}
            <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              {t("解像度")}
              <select
                value={`${resolution.width}x${resolution.height}`}
                onChange={(e) => applyResolution(e.target.value)}
                title={t("デスクトップの実解像度です。表示中に変えた場合は次回のデスクトップ起動から反映されます")}
                className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-[11px] text-slate-800 dark:text-slate-100"
              >
                {RES_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={restart}
              className="rounded bg-sky-700 px-3 py-1 text-xs hover:bg-sky-600"
            >
              {t("再起動")}
            </button>
            <button
              onClick={backToSettings}
              className="rounded bg-slate-700 px-3 py-1 text-xs hover:bg-slate-600"
            >
              {t("設定")}
            </button>
            <button
              onClick={() => {
                setBarsOpen((v) => {
                  save(BARS_KEY, v ? "0" : "1");
                  return !v;
                });
              }}
              className={`rounded px-3 py-1 text-xs ${barsOpen ? "bg-sky-700 hover:bg-sky-600" : "bg-slate-700 hover:bg-slate-600"}`}
              aria-expanded={barsOpen}
              title={barsOpen ? t("下部バーを隠す") : t("下部バーを表示")}
            >
              {t("下部バー")} {barsOpen ? "▴" : "▾"}
            </button>
          </>
        ) : null}
        <button
          onClick={toggleFullscreen}
          className="rounded bg-slate-700 px-3 py-1 text-xs hover:bg-slate-600"
        >
          {t("全画面")}
        </button>
      </div>

      {/* OOM guard banner (Wave 7): shown instead of booting when
          the configured guest RAM / CPU count looks likely to get
          the tab killed on this device. */}
      {oomWarn ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-500/40 bg-amber-950 px-3 py-2 text-xs text-amber-100">
          <span>
            <span className="inline-flex items-center gap-1"><LucideGlyph name="triangle-alert" size={13} /> {t("端末のメモリ不足で、Linux やブラウザが強制終了するおそれがあります")}</span>（
            {t("お使いの端末のメモリは約 {gb} GB です。Linux のメモリは {rec} MB 以下が推奨です", {
              gb: oomWarn.gb,
              rec: oomWarn.rec,
            })}）
          </span>
          <span className="ml-auto flex gap-2">
            <button
              onClick={bootWithRecommended}
              className="rounded bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-500"
            >
              {t("推奨値で起動")}
            </button>
            <button
              onClick={bootAnyway}
              className="rounded bg-slate-700 px-3 py-1 text-slate-100 hover:bg-slate-600"
            >
              {t("そのまま起動")}
            </button>
          </span>
        </div>
      ) : null}

      {/* host frame (terminal lives on the isolated host page) */}
      <div
        className="relative min-h-0 flex-1"
        onDragOver={(e) => {
          if (phase === "running") {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (phase === "running") void handleDrop(e);
        }}
      >
        <iframe
          key={mount.key}
          ref={iframeRef}
          src={`${LINUX_HOST_URL}#webosLinux=${mount.nonce}`}
          onLoad={handleLoad}
          title="Linux"
          // Delegates cross-origin isolation to the host document:
          // the host sends its own COOP/COEP, but Chrome only makes
          // a cross-origin iframe cross-origin isolated (SharedArray-
          // Buffer, needed for the Linux SMP multicore boot) when the
          // embedder grants it via this allow token (measured
          // 2026-12-05: without it crossOriginIsolated === false in
          // the host, with it true). Harmless where unsupported.
          allow="cross-origin-isolated"
          className="absolute inset-0 h-full w-full border-0"
        />

        {showSetupLog ? (
          <div
            className={`absolute inset-x-0 bottom-0 z-10 flex flex-col border-t border-white/10 bg-slate-950/95 ${
              logOpen ? "h-[48%]" : ""
            }`}
          >
            <div className="flex items-center gap-2 px-3 py-1.5">
              <span className="text-[11px] font-bold text-slate-300">
                {t("セットアップのログ")}
              </span>
              <span className="min-w-0 flex-1" />
              <button
                onClick={() => setLogOpen((o) => !o)}
                className="rounded bg-slate-700 px-2 py-0.5 text-[11px] text-slate-100 hover:bg-slate-600"
              >
                {logOpen ? t("閉じる") : t("開く")}
              </button>
            </div>
            {logOpen ? (
              <div
                ref={logScrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  logStickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                }}
                className="min-h-0 flex-1 overflow-y-auto px-3 pb-2"
              >
                <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-300">
                  {setupLog}
                </pre>
              </div>
            ) : null}
          </div>
        ) : null}

        {phase === "settings" ? (
          <div className="absolute inset-0 overflow-y-auto bg-slate-950/95 p-4">
            <div className="mx-auto max-w-xl">
              <h2 className="text-base font-semibold">{t("Linux の設定")}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {t(
                  "本物の Linux カーネル（unkernel）をブラウザの中で実行します。疑似シェルの「ターミナル」アプリとは別物で、apt / apk でパッケージを入れて本当に使えます。",
                )}
              </p>

              <h3 className="mt-4 text-xs font-bold text-slate-300">
                {t("ディストリビューション")}
              </h3>
              <div className="mt-2 grid gap-2">
                {DISTROS.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      setDistro(d.id);
                      save(DISTRO_KEY, d.id);
                    }}
                    className={`rounded-xl border p-3 text-left ${
                      distro === d.id
                        ? "border-sky-500 bg-sky-950/50"
                        : "border-white/10 bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <div className="text-sm font-medium">
                      {t(d.label)}
                      {d.id === "debian" ? (
                        <span className="ml-2 rounded-full bg-sky-700 px-2 py-0.5 text-[10px]">
                          {t("既定")}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {t(d.blurb)}
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  {t("メモリ")}
                  <select
                    value={memoryMiB}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setMemoryMiB(n);
                      save(MEMORY_KEY, String(n));
                    }}
                    className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {MEMORY_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n} MB
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  {t("CPU コア")}
                  <select
                    value={cpus}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setCpus(n);
                      save(CPU_KEY, String(n));
                    }}
                    className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {CPU_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-slate-400">
                    {t("2以上でマルチコア起動（対応しない環境では自動で通常起動になります）")}
                  </span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  {t("解像度（デスクトップ）")}
                  <select
                    value={`${resolution.width}x${resolution.height}`}
                    onChange={(e) => {
                      const preset = RES_PRESETS.find((p) => p.id === e.target.value) ?? RES_PRESETS[1];
                      setResolutionState({ width: preset.width, height: preset.height });
                      save(RES_KEY, preset.id);
                    }}
                    className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {RES_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-slate-400">
                    {t("ゲスト画面の実解像度です（表示の拡大縮小ではありません）")}
                  </span>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={network}
                    onChange={(e) => {
                      setNetwork(e.target.checked);
                      save(NETWORK_KEY, e.target.checked ? "1" : "0");
                    }}
                  />
                  {t("ネットワークを使う（Wisp 経由）")}
                </label>
                {cpus >= 2 ? (
                  <p className="w-full text-[11px] leading-relaxed text-amber-400">
                    {t(
                      "2コア以上は仕様上、起動から約30分で新規ネット接続ができなくなります（長時間の作業は1コア推奨）",
                    )}
                  </p>
                ) : null}
                {deviceMemoryGB && recommendedMemoryMiB ? (
                  <p className="w-full text-[11px] leading-relaxed text-slate-400">
                    {t(
                      "お使いの端末のメモリは約 {gb} GB です。Linux のメモリは {rec} MB 以下が推奨です",
                      { gb: deviceMemoryGB, rec: recommendedMemoryMiB },
                    )}
                  </p>
                ) : null}
              </div>

              {distro === "debian" ? (
                <div className="mt-4 rounded-xl bg-white/5 p-3">
                  <label className="flex items-start gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={eatmydata}
                      onChange={(e) => {
                        setEatmydata(e.target.checked);
                        save(EATMYDATA_KEY, e.target.checked ? "1" : "0");
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-bold text-slate-200">
                        {t("パッケージ操作を高速化する（eatmydata）")}
                      </span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">
                        {t(
                          "apt のディスク同期待ち（fsync）を無効化して、パッケージのインストールを速くします。対象はデスクトップの初回セットアップと、ターミナルで実行する apt / apt-get / dpkg です（通常のアプリやファイルの動作には影響しません）。代わりに、インストールの最中にブラウザが落ちたり端末が止まったりすると、パッケージ管理の状態が壊れる可能性があります。壊れた場合も、再起動時の自動修復で直ることがほとんどです。",
                        )}
                      </span>
                    </span>
                  </label>
                </div>
              ) : null}

              {distro === "debian" ? (
                <div className="mt-4 rounded-xl bg-white/5 p-3">
                  <label className="flex items-start gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={desktop}
                      onChange={(e) => {
                        setDesktop(e.target.checked);
                        save(DESKTOP_KEY, e.target.checked ? "1" : "0");
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-bold text-slate-200">
                        {t("デスクトップを使う（Ubuntu 風 GNOME）")}
                      </span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">
                        {t(
                          "Debian の GNOME デスクトップを土台に、Ubuntu のテーマ（Yaru）・フォント・左側ドックで Ubuntu Desktop の見た目と操作感に寄せたものです。Ubuntu 純正パッケージ（ubuntu-desktop 本体）は Debian には無いので、そのものではありません。",
                        )}
                      </span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">
                        {t(
                          "初回だけセットアップが必要です：約570パッケージ（数百MB）をダウンロードして入れるため、回線と端末の速さによっては30分〜数時間かかります。ネットワーク必須です。入れた後は保存用ディスクに残り、次回からはそのまま起動します。メモリは 2048MB 推奨です。",
                        )}
                      </span>
                    </span>
                  </label>
                </div>
              ) : null}

              <div className="mt-4 rounded-xl bg-white/5 p-3">
                <h3 className="text-xs font-bold text-slate-200">{t("保存用ディスク")}</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {t(
                    "入れたパッケージや作ったファイルは端末内の保存用ディスクに残り、再起動しても消えません。ディストリビューションを切り替えても、もう一方のデータは残ります。",
                  )}
                </p>
                {resetState === "confirm" ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-red-300">
                      {t("本当に初期化しますか？ 入れたパッケージやファイルはすべて消えます。")}
                    </span>
                    <button
                      onClick={resetDisk}
                      className="rounded bg-red-600 px-3 py-1 text-xs font-medium hover:bg-red-500"
                    >
                      {t("初期化する")}
                    </button>
                    <button
                      onClick={() => setResetState("idle")}
                      className="rounded bg-slate-700 px-3 py-1 text-xs hover:bg-slate-600"
                    >
                      {t("やめる")}
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      onClick={() => setResetState("confirm")}
                      className="rounded bg-slate-700 px-3 py-1 text-xs hover:bg-slate-600"
                    >
                      {t("保存用ディスクを初期化")}
                    </button>
                    {resetState === "done" ? (
                      <span className="text-[11px] text-emerald-300">{t("初期化しました")}</span>
                    ) : null}
                  </div>
                )}
              </div>

              <button
                onClick={startBoot}
                className="mt-5 w-full rounded bg-emerald-600 px-4 py-2.5 text-sm font-medium hover:bg-emerald-500"
              >
                {t("Linux を起動")}
              </button>

              <p className="mt-4 text-[10px] leading-relaxed text-slate-500">
                {t(
                  "unkernel（JavaScript SDK は MIT ライセンス）と Linux カーネル（GPL-2.0）を WebAssembly で実行しています。ライセンス全文はホストページの /linux/licenses/ にあります。対応ブラウザ: Chrome / Edge 137以降、Firefox 153以降、Safari 27以降。",
                )}
              </p>
            </div>
          </div>
        ) : null}

        {dragOver ? (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-sky-400 bg-sky-950/70">
            <span className="text-sm font-medium text-sky-200">
              {t("ドロップでゲストの /home/user/Downloads へ転送（1ファイル上限 32 MB）")}
            </span>
          </div>
        ) : null}
      </div>

      {/* Wave 2.5: single-app launcher (Debian, running only). Each
          tile asks the host to run one catalogued GUI app as a
          wland window; the host installs it on first use. */}
      {phase === "running" && distro === "debian" ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-slate-900 px-3 py-1.5 text-[11px]">
          <span className="text-slate-400">{t("アプリ単体起動")}</span>
          {WLAND_LAUNCHER.map((a) => (
            <button
              key={a.id}
              onClick={() => channelRef.current?.postRunApp(a.id)}
              className="rounded bg-violet-800 px-2.5 py-1 text-slate-100 hover:bg-violet-700"
            >
              {a.label}
            </button>
          ))}
          <span className="text-slate-500">
            {t("Wayland アプリをこの画面の中にウィンドウとして開きます（未導入のアプリは初回にインストールします）")}
          </span>
        </div>
      ) : null}

      {/* Wave 3: file / backup bar + special key bar (running only).
          Wave 6: both bars collapse behind the toolbar's 下部バー
          toggle (default closed, persisted). The special-key bar
          still auto-shows at phone widths, where the on-screen
          keyboard has no Esc / Ctrl / arrows. */}
      {phase === "running" ? (
        <>
          {barsOpen ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-slate-900 px-3 py-1.5 text-[11px]">
            <button
              onClick={() => channelRef.current?.postExportDisk()}
              className="rounded bg-slate-700 px-2.5 py-1 hover:bg-slate-600"
            >
              {t("ディスクをバックアップ")}
            </button>
            {restoreArmed ? (
              <>
                <span className="text-red-300">
                  {t("復元すると今の保存用ディスクはバックアップの内容に置き換わり、Linux は停止します。")}
                </span>
                <button
                  onClick={() => restoreInputRef.current?.click()}
                  className="rounded bg-red-600 px-2.5 py-1 font-medium hover:bg-red-500"
                >
                  {t("ファイルを選んで復元")}
                </button>
                <button
                  onClick={() => setRestoreArmed(false)}
                  className="rounded bg-slate-700 px-2.5 py-1 hover:bg-slate-600"
                >
                  {t("やめる")}
                </button>
              </>
            ) : (
              <button
                onClick={() => setRestoreArmed(true)}
                className="rounded bg-slate-700 px-2.5 py-1 hover:bg-slate-600"
              >
                {t("バックアップから復元")}
              </button>
            )}
            <input
              ref={restoreInputRef}
              type="file"
              accept=".gz,.kwsparse"
              hidden
              onChange={(e) => void handleRestoreFile(e)}
            />
            <button
              onClick={() => channelRef.current?.postExportPackages()}
              className="rounded bg-slate-700 px-2.5 py-1 hover:bg-slate-600"
            >
              {t("パッケージ一覧を書き出し")}
            </button>
            <span className="text-slate-500">
              {t("ファイルはこの画面へのドラッグ＆ドロップでゲストの Downloads へ送れます。ゲストから取り出す場合はディスクのバックアップを使ってください。")}
            </span>
            {wave3Msg ? (
              <span className="w-full text-slate-300">{wave3Msg}</span>
            ) : null}
          </div>
          ) : null}

          {barsOpen || isMobile ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 bg-slate-900 px-3 py-1.5">
            {(
              [
                ["Esc", "Escape"],
                ["Tab", "Tab"],
                ["Enter", "Enter"],
                ["⌫", "Backspace"],
                ["Del", "Delete"],
                ["←", "ArrowLeft"],
                ["↑", "ArrowUp"],
                ["↓", "ArrowDown"],
                ["→", "ArrowRight"],
              ] as [string, string][]
            ).map(([label, code]) => (
              <button
                key={code}
                onClick={() => sendKey(code)}
                className="min-w-9 rounded bg-slate-700 px-2 py-1.5 text-xs hover:bg-slate-600"
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => setCtrlArmed((v) => !v)}
              className={`min-w-9 rounded px-2 py-1.5 text-xs ${
                ctrlArmed ? "bg-orange-600 font-bold" : "bg-slate-700 hover:bg-slate-600"
              }`}
            >
              Ctrl
            </button>
            <button
              onClick={() => setAltArmed((v) => !v)}
              className={`min-w-9 rounded px-2 py-1.5 text-xs ${
                altArmed ? "bg-orange-600 font-bold" : "bg-slate-700 hover:bg-slate-600"
              }`}
            >
              Alt
            </button>
            <button
              onClick={() => void pasteClipboard()}
              className="min-w-9 rounded bg-slate-700 px-2 py-1.5 text-xs hover:bg-slate-600"
            >
              {t("貼り付け")}
            </button>
            {ctrlArmed ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-orange-300">Ctrl +</span>
                {CTRL_LETTERS.map((letter) => (
                  <button
                    key={letter}
                    onClick={() => sendKey(`Key${letter}`)}
                    className="min-w-8 rounded bg-orange-900 px-2 py-1.5 text-xs hover:bg-orange-800"
                  >
                    {letter}
                  </button>
                ))}
              </span>
            ) : null}
          </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
