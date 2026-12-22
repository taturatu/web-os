import { useCallback, useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import type { V86 } from "v86";
import { getWispUrl, selectWispEndpoint, toV86RelayUrl } from "../lib/wisp";

/**
 * Linux app: v86 (x86 emulator in WebAssembly) + xterm.js serial console.
 *
 * Guests:
 *  - Alpine Linux 3.21 (default): a real distribution with the apk package
 *    manager. The ISO is the stock alpine-virt x86 ISO plus one extra file,
 *    /webos.apkovl.tar.gz (an Alpine overlay), which: replaces /etc/inittab
 *    with autologin root shells on tty0 (VGA) and ttyS0 (the serial pane
 *    below) — boot finishes at a root prompt, no login anywhere — and adds
 *    the remote apk repositories next to the CD repo. The ISO is ~50 MB,
 *    above the 25 MB per-file limit of the hosting, so it is served split
 *    into 8 MiB parts and v86 reassembles it on demand
 *    (cdrom use_parts; part sizes live in /images/alpine-webos-v3.json;
 *    part files are named alpine-webos-v3-<start>-<end>.iso — v86's
 *    partfile loader inserts "-" between basename and start offset).
 *    The guest runs from RAM: packages installed with apk vanish on
 *    reboot — save a snapshot (below) to keep them.
 *  - Buildroot (legacy): the original minimal ISO from the v86 project,
 *    kept as a fallback. No package manager.
 *
 * Assets:
 *  - v86.wasm is copied to /v86/ from the npm package by scripts/copy-assets.mjs
 *  - SeaBIOS / VGA BIOS / the Buildroot Linux ISO are downloaded to public/
 *    by `npm run setup:v86`; if they are missing we fall back to the exact
 *    same files on the official v86 CDN (https://copy.sh/v86/...).
 *
 * Networking (honest note): v86 supports a `wisp://` network relay backend,
 * and we wire it to the same Wisp worker the browser proxy uses. v86's relay
 * protocol expects raw Wisp streams for its virtual NIC; our worker speaks
 * standard Wisp v1 TCP, which covers TCP traffic. UDP/DNS behaviour depends
 * on the guest and is not guaranteed — treat networking as experimental.
 */

const CDN = "https://copy.sh/v86";

/* ---------------- guests ---------------- */

type GuestId = "alpine" | "buildroot";

const GUEST_KEY = "webos.linuxGuest";

const GUESTS: { id: GuestId; label: string; memoryMiB: number }[] = [
  { id: "alpine", label: "Alpine Linux 3.21 (apk)", memoryMiB: 512 },
  { id: "buildroot", label: "Buildroot (legacy)", memoryMiB: 128 },
];

function loadGuest(): GuestId {
  try {
    return localStorage.getItem(GUEST_KEY) === "buildroot" ? "buildroot" : "alpine";
  } catch {
    return "alpine";
  }
}

interface AlpineManifest {
  url: string;
  size: number;
  chunkSize: number;
}

/* ---------------- GUI auto-setup (Alpine only) ---------------- */

const GUI_KEY = "webos.linuxGuiAuto";

/**
 * Packages for the GUI stack: Xorg with the VESA + fbdev drivers (v86's
 * VGA implements VBE; fbdev is the fallback), evdev input, the Openbox
 * window manager, an xterm, and Dillo — a ~600 KB FLTK browser that is
 * realistically the only graphical browser a v86-emulated CPU can run.
 * Dillo keeps its cookies/profile in /root/.dillo, which lives in guest
 * RAM — so persistence is provided by the snapshot flow below.
 */
const GUI_PACKAGES =
  "xorg-server xf86-video-vesa xf86-video-fbdev xf86-input-evdev xinit openbox dillo xterm font-dejavu";

function loadGuiAuto(): boolean {
  try {
    return localStorage.getItem(GUI_KEY) === "1";
  } catch {
    return false;
  }
}

async function loadAlpineManifest(): Promise<AlpineManifest> {
  // no-store + a versioned filename: the /images/* cache rule is
  // max-age=86400, and a stale manifest would point the emulator at
  // superseded part URLs (an earlier naming bug served the SPA fallback
  // for those URLs, and browsers happily cached the HTML for a day).
  const res = await fetch("/images/alpine-webos-v3.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`Alpine image manifest missing (HTTP ${res.status})`);
  return (await res.json()) as AlpineManifest;
}

async function resolveAsset(localPath: string, cdnUrl: string): Promise<string> {
  try {
    const res = await fetch(localPath, { method: "HEAD" });
    if (res.ok) return localPath;
  } catch {
    /* fall through to CDN */
  }
  return cdnUrl;
}

/* ---------------- IndexedDB snapshot store ---------------- */

const IDB_DB = "webos-v86";
const IDB_STORE = "snapshots";
const IDB_KEY = "latest";
/** Auto-save snapshots live under their own key so they never clobber the
 * manual snapshot (and vice versa). Only the newest auto-save is kept. */
const IDB_KEY_AUTO = "auto-latest";

/* ---------------- auto-save settings ---------------- */

const AUTOSAVE_KEY = "webos.linuxAutoSave";
/** User-facing cadence: one auto-save attempt every 10 s while running.
 * If a capture takes longer than that, the next tick is skipped (never
 * overlapped), so the effective interval is max(10 s, capture time). */
const AUTO_SAVE_INTERVAL_MS = 10_000;

function loadAutoSave(): boolean {
  try {
    return localStorage.getItem(AUTOSAVE_KEY) !== "0";
  } catch {
    return true;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(value: ArrayBuffer, key: string = IDB_KEY): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet(key: string = IDB_KEY): Promise<ArrayBuffer | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbHas(key: string = IDB_KEY): Promise<boolean> {
  // Existence check only — use getKey so we don't deserialize the whole
  // (hundreds of MB) snapshot just to answer "is there one?".
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).getKey(key);
    req.onsuccess = () => resolve(req.result !== undefined);
    req.onerror = () => reject(req.error);
  });
}

/* ---------------- component ---------------- */

type BootState = "idle" | "loading" | "running" | "stopped" | "error";

export default function LinuxApp() {
  const screenRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<HTMLDivElement>(null);
  const emulatorRef = useRef<V86 | null>(null);
  const termInstanceRef = useRef<Terminal | null>(null);

  const [bootState, setBootState] = useState<BootState>("idle");
  const [status, setStatus] = useState("Not started. Press “Start Linux” to boot.");
  const [networkEnabled, setNetworkEnabled] = useState(true);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [hasAutoSnapshot, setHasAutoSnapshot] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [autoSave, setAutoSave] = useState<boolean>(() => loadAutoSave());
  const [autoSaveInfo, setAutoSaveInfo] = useState("");
  /** Mutex shared by manual save/restore and the auto-save loop: v86 state
   * operations must never overlap. The loop skips a tick while set. */
  const snapshotOpRef = useRef(false);
  const autoSaveCountRef = useRef(0);
  const [guest, setGuest] = useState<GuestId>(() => loadGuest());
  const [guiAuto, setGuiAuto] = useState<boolean>(() => loadGuiAuto());
  const [guiPhase, setGuiPhase] = useState<string>("");

  const chooseGuest = (id: GuestId) => {
    setGuest(id);
    try {
      localStorage.setItem(GUEST_KEY, id);
    } catch {
      /* storage unavailable */
    }
  };

  const chooseGuiAuto = (on: boolean) => {
    setGuiAuto(on);
    try {
      localStorage.setItem(GUI_KEY, on ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  };

  const chooseAutoSave = (on: boolean) => {
    setAutoSave(on);
    try {
      localStorage.setItem(AUTOSAVE_KEY, on ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  };

  /* ---- serial-driven GUI automation ----
   * The serial console (ttyS0) is an autologin root shell, so the app can
   * drive the guest: watch serial output for the shell banner, then type
   * the setup commands. State machine phases:
   *   wait-prompt -> apk (installing) -> xstart (launching X) -> done
   * If a snapshot exists it already contains the installed GUI and the
   * browser profile (cookies included), so instead of reinstalling we
   * restore the snapshot right after the emulator is ready.
   */
  const serialBufRef = useRef("");
  const guiRef = useRef<{ phase: "idle" | "wait-prompt" | "apk" | "xstart" | "done"; startedAt: number }>({
    phase: "idle",
    startedAt: 0,
  });

  const sendSerial = useCallback((text: string) => {
    const emu = emulatorRef.current;
    if (!emu) return;
    // serial0_send takes one char code at a time in v86's API.
    for (const ch of text) emu.serial0_send(ch);
  }, []);

  // Insurance for keyboard-less devices (phones): if the guest ever
  // stops at a prompt that waits for Enter (the ISOLINUX "boot:" prompt
  // did exactly this before the ISO was made non-interactive), the user
  // has no physical keyboard to answer with. Send Enter on both input
  // paths ISOLINUX / the guest listens to: PS/2 scancodes (make 0x1C /
  // break 0x9C) for the VGA console, and CR on serial (syslinux.cfg has
  // SERIAL 0; after boot it is a harmless newline at the ttyS0 shell).
  const sendEnterKey = useCallback(() => {
    const emu = emulatorRef.current;
    if (!emu) return;
    emu.keyboard_send_scancodes([0x1c, 0x9c]);
    sendSerial("\r");
  }, [sendSerial]);

  const runGuiAutomation = useCallback(() => {
    const st = guiRef.current;
    if (st.phase !== "wait-prompt") return;
    st.phase = "apk";
    st.startedAt = Date.now();
    setGuiPhase("GUI セットアップ中： X / Openbox / Dillo を apk でインストールしています（初回のみ・200MB超の取得で数十分かかることがあります）…");
    // The guest root is a RAM tmpfs whose cap is well below total RAM;
    // the X stack (~236MB installed) overflows it and apk dies with
    // "No space left on device" (measured 2026-11-24). Widen the tmpfs
    // first; ignore failure in case / is not a plain tmpfs.
    sendSerial(
      // apk の取得ストリームが停滞（無期限ハング）・リセットされることが
      // 実測されたため、update 先行＋timeout 付きリトライで完走率を上げる。
      `mount -o remount,size=92% / 2>/dev/null; for i in 1 2 3; do timeout 240 apk update >> /tmp/webos-gui-apk.log 2>&1 && break; sleep 3; done; grc=1; for i in 1 2 3; do timeout 1500 apk add ${GUI_PACKAGES} >> /tmp/webos-gui-apk.log 2>&1; grc=$?; [ $grc -eq 0 ] && break; sleep 3; done; echo WEBOS_GUI_APK_DONE rc=$grc\n`,
    );
  }, [sendSerial]);

  const finishGuiSetup = useCallback(
    (ok: boolean, note: string) => {
      guiRef.current.phase = "done";
      setGuiPhase(note);
      if (ok) {
        // Persist the whole guest (GUI + Dillo profile/cookies) so the
        // next boot can restore it instead of reinstalling.
        void saveSnapshotRef.current?.();
      }
    },
    [],
  );
  const saveSnapshotRef = useRef<(() => Promise<void>) | null>(null);
  const restoreSnapshotRef = useRef<(() => Promise<void>) | null>(null);

  // Watch the serial stream for the automation markers.
  const handleSerialForGui = useCallback(
    (text: string) => {
      const st = guiRef.current;
      if (st.phase === "idle" || st.phase === "done") return;
      serialBufRef.current = (serialBufRef.current + text).slice(-8192);
      const buf = serialBufRef.current;
      if (st.phase === "wait-prompt" && buf.includes("Web OS Alpine: root shell")) {
        serialBufRef.current = "";
        runGuiAutomation();
      } else if (st.phase === "apk") {
        const m = buf.match(/WEBOS_GUI_APK_DONE rc=(\d+)/);
        if (m) {
          serialBufRef.current = "";
          if (m[1] !== "0") {
            finishGuiSetup(false, "GUI セットアップ失敗： apk のインストールがエラーになりました（ゲスト内の /tmp/webos-gui-apk.log を確認してください）。");
            return;
          }
          st.phase = "xstart";
          st.startedAt = Date.now();
          setGuiPhase("GUI セットアップ中： X サーバを起動しています…");
          sendSerial(
            // v86 の VGA は QEMU/Bochs 標準 VGA で、fb/drm デバイスが無いと
            // Xorg が "no screens found" で落ちる（実測）。bochs ドライバを
            // 先に読み込んで /dev/dri/card0 と /dev/fb0 を作る。入力も
            // /dev/input が無いと X に届かないため evdev/atkbd/psmouse を
            // 読み込み、udev 無しでも拾えるよう静的な xorg.conf を置く。
            // Dillo は既定で Cookie 無効なので cookiesrc で許可し、
            // プロファイルが /root/.dillo に揃うよう HOME=/root で起動する。
            "modprobe bochs 2>/dev/null; modprobe evdev 2>/dev/null; modprobe atkbd 2>/dev/null; modprobe psmouse 2>/dev/null; sleep 1\n" +
              "mkdir -p /etc/X11/xorg.conf.d /root/.dillo\n" +
              "printf 'Section \"ServerFlags\"\\n    Option \"AutoAddDevices\" \"off\"\\nEndSection\\nSection \"InputDevice\"\\n    Identifier \"webos-kbd\"\\n    Driver \"evdev\"\\n    Option \"Device\" \"/dev/input/event0\"\\nEndSection\\nSection \"InputDevice\"\\n    Identifier \"webos-mouse\"\\n    Driver \"evdev\"\\n    Option \"Device\" \"/dev/input/event1\"\\nEndSection\\n' > /etc/X11/xorg.conf.d/10-webos-input.conf\n" +
              "printf 'DEFAULT ACCEPT\\n' > /root/.dillo/cookiesrc\n" +
              "printf 'xterm &\\ndillo &\\nexec openbox\\n' > /root/.xinitrc\n" +
              "HOME=/root nohup startx > /tmp/webos-gui-x.log 2>&1 &\n" +
              "sleep 8; ls /tmp/.X11-unix/ 2>/dev/null; echo WEBOS_GUI_X_CH'ECK' done\n",
          );
        } else if (Date.now() - st.startedAt > 40 * 60 * 1000) {
          finishGuiSetup(false, "GUI セットアップがタイムアウトしました（apk の取得に40分以上かかっています）。ネットワーク状態を確認して再起動してください。");
        }
      } else if (st.phase === "xstart") {
        if (buf.includes("WEBOS_GUI_X_CHECK")) {
          serialBufRef.current = "";
          // /tmp/.X11-unix/X0 existing is echoed by ls right before the marker.
          const hasX = /X0/.test(buf);
          if (hasX) {
            finishGuiSetup(
              true,
              "GUI を起動しました（VGA 画面に X / Openbox / Dillo が表示されます）。この状態をスナップショットに自動保存しました — 次回からは復元で起動し、Dillo の Cookie・プロファイルもその時点のものが戻ります。",
            );
          } else {
            finishGuiSetup(false, "X サーバの起動を確認できませんでした（ゲスト内の /tmp/webos-gui-x.log と /var/log/Xorg.0.log を確認してください）。");
          }
        } else if (Date.now() - st.startedAt > 120000) {
          finishGuiSetup(false, "X サーバの起動確認がタイムアウトしました。");
        }
      }
    },
    [runGuiAutomation, sendSerial, finishGuiSetup],
  );

  useEffect(() => {
    idbHas().then(setHasSnapshot).catch(() => setHasSnapshot(false));
    idbHas(IDB_KEY_AUTO).then(setHasAutoSnapshot).catch(() => setHasAutoSnapshot(false));
  }, []);

  // xterm setup (once)
  useEffect(() => {
    if (!termRef.current || termInstanceRef.current) return;
    const term = new Terminal({
      fontSize: 12,
      theme: { background: "#0b1220" },
      convertEol: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(termRef.current);
    fit.fit();
    termInstanceRef.current = term;
    term.writeln("\x1b[90m[v86 serial console — guest output on ttyS0 appears here]\x1b[0m");
    term.onData((data) => {
      emulatorRef.current?.serial0_send(data);
    });
    const onResize = () => {
      try {
        fit.fit();
      } catch {
        /* container hidden */
      }
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      term.dispose();
      termInstanceRef.current = null;
    };
  }, []);

  const start = useCallback(async () => {
    if (emulatorRef.current || bootState === "loading") return;
    setBootState("loading");
    const guestDef = GUESTS.find((g) => g.id === guest) ?? GUESTS[0];
    setStatus(`Resolving assets for ${guestDef.label}…`);
    try {
      const [biosUrl, vgaBiosUrl] = await Promise.all([
        resolveAsset("/v86/seabios.bin", `${CDN}/bios/seabios.bin`),
        resolveAsset("/v86/vgabios.bin", `${CDN}/bios/vgabios.bin`),
      ]);

      // Per-guest CD-ROM: Alpine is served in 8 MiB split parts (hosting
      // per-file limit), Buildroot as one small ISO (CDN fallback kept).
      let cdrom: { url: string } | { url: string; async: true; use_parts: boolean; fixed_chunk_size: number; size: number };
      if (guest === "alpine") {
        const m = await loadAlpineManifest();
        cdrom = {
          url: m.url,
          async: true,
          use_parts: true,
          fixed_chunk_size: m.chunkSize,
          size: m.size,
        };
        setStatus(`Loading emulator… Alpine ISO in ${Math.ceil(m.size / m.chunkSize)} parts (fetched on demand).`);
      } else {
        const isoUrl = await resolveAsset("/images/linux.iso", `${CDN}/images/linux.iso`);
        cdrom = { url: isoUrl };
        setStatus(`Loading emulator… ISO: ${isoUrl}`);
      }

      const { V86: V86Ctor } = await import("v86");
      if (!screenRef.current) throw new Error("screen container missing");

      // Pick the relay endpoint the same way the browser proxy does
      // (self-hosted primary, Cloudflare Worker fallback). Note the Worker is
      // TCP-only, so guest DNS/UDP do not work over the fallback.
      await selectWispEndpoint();
      const wispUrl = getWispUrl();
      const emulator = new V86Ctor({
        wasm_path: "/v86/v86.wasm",
        memory_size: guestDef.memoryMiB * 1024 * 1024,
        vga_memory_size: 8 * 1024 * 1024,
        screen_container: screenRef.current,
        bios: { url: biosUrl },
        vga_bios: { url: vgaBiosUrl },
        cdrom,
        autostart: true,
        ...(networkEnabled
          ? {
              net_device: {
                type: "ne2k" as const,
                relay_url: toV86RelayUrl(wispUrl),
              },
            }
          : {}),
      });
      emulatorRef.current = emulator;

      emulator.add_listener("serial0-output-byte", (byte: number) => {
        termInstanceRef.current?.write(new Uint8Array([byte]));
        if (guiRef.current.phase !== "idle" && guiRef.current.phase !== "done") {
          handleSerialForGui(String.fromCharCode(byte));
        }
      });
      emulator.add_listener("emulator-ready", () => {
        setBootState("running");
        // GUI auto-setup (Alpine only): with a snapshot, restore it (the
        // GUI + browser profile/cookies come back with it); without one,
        // arm the serial automation that installs and launches the GUI
        // once the root shell is up.
        // Ask IndexedDB directly instead of trusting the hasSnapshot state:
        // if the user pressed Start before the mount-time check resolved,
        // the state would still say "no snapshot" and we'd needlessly
        // reinstall everything (measured 2026-11-24).
        if (guiAuto && guest === "alpine") {
          void (async () => {
            const has = await idbHas().catch(() => hasSnapshot);
            // Fall back to the newest auto-save when there is no manual
            // snapshot: it holds the same GUI + browser state, just taken
            // automatically. restoreSnapshot() applies the same fallback.
            const hasAuto = has ? false : await idbHas(IDB_KEY_AUTO).catch(() => false);
            if (has || hasAuto) {
              if (has) setHasSnapshot(true);
              if (hasAuto) setHasAutoSnapshot(true);
              setGuiPhase(
                has
                  ? "GUI 自動セットアップ： 保存済みスナップショットを復元します（GUI とブラウザの状態が戻ります）…"
                  : "GUI 自動セットアップ： 自動保存スナップショットを復元します（GUI とブラウザの状態が戻ります）…",
              );
              void restoreSnapshotRef.current?.();
              guiRef.current.phase = "done";
            } else {
              guiRef.current.phase = "wait-prompt";
              guiRef.current.startedAt = Date.now();
              serialBufRef.current = "";
              setGuiPhase("GUI 自動セットアップ： ルートシェルの起動を待っています…");
            }
          })();
        }
        const net = networkEnabled
          ? ` Network relay: ${toV86RelayUrl(wispUrl)} (experimental, TCP via Wisp).`
          : " (network disabled).";
        setStatus(
          guest === "alpine"
            ? `Running — Alpine is booting; a root shell appears automatically (no login). Install software with: apk add <package>. Packages live in RAM — save a snapshot to keep them.${net}`
            : `Running.${net}`,
        );
      });
      emulator.add_listener("download-error", (info: unknown) => {
        setBootState("error");
        setStatus(`Asset download failed: ${JSON.stringify(info)}`);
      });
    } catch (err) {
      setBootState("error");
      setStatus(`Failed to start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [bootState, networkEnabled, guest, guiAuto, hasSnapshot, handleSerialForGui]);

  const stop = useCallback(async () => {
    const emu = emulatorRef.current;
    if (!emu) return;
    emulatorRef.current = null;
    guiRef.current.phase = "idle";
    setGuiPhase("");
    try {
      await emu.destroy();
    } catch {
      /* already gone */
    }
    setBootState("stopped");
    setStatus("Stopped. You can start it again.");
  }, []);

  // Cleanup on unmount (window closed)
  useEffect(() => {
    return () => {
      const emu = emulatorRef.current;
      emulatorRef.current = null;
      if (emu) void emu.destroy().catch(() => undefined);
    };
  }, []);

  const saveSnapshot = useCallback(async () => {
    const emu = emulatorRef.current;
    if (!emu) return;
    if (snapshotOpRef.current) {
      setStatus("Another snapshot operation is in progress — try again in a moment.");
      return;
    }
    snapshotOpRef.current = true;
    setSnapshotBusy(true);
    try {
      const state = await emu.save_state();
      await idbPut(state);
      setHasSnapshot(true);
      setStatus(`Snapshot saved to IndexedDB (${(state.byteLength / 1024 / 1024).toFixed(1)} MB).`);
    } catch (err) {
      setStatus(`Snapshot failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      snapshotOpRef.current = false;
      setSnapshotBusy(false);
    }
  }, []);

  const restoreSnapshot = useCallback(async () => {
    const emu = emulatorRef.current;
    if (!emu) return;
    if (snapshotOpRef.current) {
      setStatus("Another snapshot operation is in progress — try again in a moment.");
      return;
    }
    snapshotOpRef.current = true;
    setSnapshotBusy(true);
    try {
      // Manual snapshot first; fall back to the newest auto-save so the
      // boot flow can revive the machine from auto-saves alone.
      let state = await idbGet();
      let source = "Snapshot";
      if (!state) {
        state = await idbGet(IDB_KEY_AUTO);
        source = "Auto-save snapshot";
      }
      if (!state) {
        setStatus("No snapshot found in IndexedDB.");
        return;
      }
      await emu.restore_state(state);
      setStatus(`${source} restored.`);
    } catch (err) {
      setStatus(`Restore failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      snapshotOpRef.current = false;
      setSnapshotBusy(false);
    }
  }, []);

  /* ---- auto-save loop ----
   * While the VM is running and the toggle is on, capture the machine
   * state every AUTO_SAVE_INTERVAL_MS into the auto key (single rotating
   * generation — the previous auto-save is overwritten). A tick that
   * finds another snapshot operation in flight is skipped outright, so
   * captures never overlap; if a capture itself takes longer than the
   * interval, the cadence simply stretches to the capture time.
   */
  const autoSaveTick = useCallback(async () => {
    const emu = emulatorRef.current;
    if (!emu || snapshotOpRef.current) return;
    snapshotOpRef.current = true;
    const t0 = performance.now();
    try {
      const state = await emu.save_state();
      await idbPut(state, IDB_KEY_AUTO);
      const secs = (performance.now() - t0) / 1000;
      autoSaveCountRef.current += 1;
      setHasAutoSnapshot(true);
      setAutoSaveInfo(
        `最終自動保存 ${new Date().toLocaleTimeString()}（${(state.byteLength / 1024 / 1024).toFixed(1)} MB・保存に ${secs.toFixed(1)} 秒・${autoSaveCountRef.current} 回目）`,
      );
    } catch (err) {
      setAutoSaveInfo(`自動保存に失敗しました： ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      snapshotOpRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (bootState !== "running" || !autoSave) return;
    const timer = setInterval(() => {
      void autoSaveTick();
    }, AUTO_SAVE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [bootState, autoSave, autoSaveTick]);

  // Let the GUI automation call the snapshot actions (defined after the
  // automation block above) without a dependency cycle.
  saveSnapshotRef.current = saveSnapshot;
  restoreSnapshotRef.current = restoreSnapshot;

  const running = bootState === "running" || bootState === "loading";

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      {/* guest selector */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900 px-3 pt-2 text-sm">
        <span className="text-xs text-slate-400">Guest OS:</span>
        {GUESTS.map((g) => (
          <button
            key={g.id}
            onClick={() => chooseGuest(g.id)}
            disabled={running}
            className={`rounded-full px-3 py-1 text-xs ${
              guest === g.id
                ? "bg-emerald-600 text-white"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            } disabled:opacity-50`}
          >
            {g.label}
          </button>
        ))}
        {guest === "alpine" && (
          <span className="text-[11px] text-slate-500">
            起動すると自動で root シェルになります（ログイン不要）。ソフト追加は <code>apk add</code>
          </span>
        )}
      </div>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900 px-3 py-2 text-sm">
        {!running ? (
          <button
            onClick={() => void start()}
            className="rounded bg-emerald-600 px-3 py-1 font-medium hover:bg-emerald-500"
          >
            ▶ Start Linux
          </button>
        ) : (
          <button
            onClick={() => void stop()}
            className="rounded bg-red-600 px-3 py-1 font-medium hover:bg-red-500"
          >
            ⏹ Stop
          </button>
        )}
        <button
          onClick={() => void saveSnapshot()}
          disabled={!running || snapshotBusy}
          className="rounded bg-sky-700 px-3 py-1 hover:bg-sky-600 disabled:opacity-40"
        >
          💾 Save snapshot
        </button>
        <button
          onClick={() => void restoreSnapshot()}
          disabled={!running || (!hasSnapshot && !hasAutoSnapshot) || snapshotBusy}
          className="rounded bg-sky-700 px-3 py-1 hover:bg-sky-600 disabled:opacity-40"
        >
          ↩ Restore snapshot
        </button>
        <button
          onClick={sendEnterKey}
          disabled={!running}
          title="ゲストへ Enter キーを送ります。boot: プロンプトなどで止まったとき用（スマホには物理キーボードが無いため）"
          className="rounded bg-slate-700 px-3 py-1 hover:bg-slate-600 disabled:opacity-40"
        >
          ⏎ Enter
        </button>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={networkEnabled}
            disabled={running}
            onChange={(e) => setNetworkEnabled(e.target.checked)}
          />
          Network via Wisp relay (experimental, applies on next boot)
        </label>
        {guest === "alpine" && (
          <label
            className="flex items-center gap-1.5 text-xs text-slate-300"
            title="起動後に X + Openbox + Dillo（軽量ブラウザ）まで自動でセットアップします"
          >
            <input
              type="checkbox"
              checked={guiAuto}
              disabled={running}
              onChange={(e) => chooseGuiAuto(e.target.checked)}
            />
            GUI を自動セットアップ（X + Openbox + Dillo ブラウザ）
          </label>
        )}
        <label
          className="flex items-center gap-1.5 text-xs text-slate-300"
          title="VM 起動中、10秒ごとに状態を自動保存します（最新の自動保存だけを保持し、手動スナップショットとは別枠です）。保存中は次の保存をスキップします"
        >
          <input
            type="checkbox"
            checked={autoSave}
            onChange={(e) => chooseAutoSave(e.target.checked)}
          />
          スナップショット自動保存（10秒ごと）
        </label>
      </div>
      <div className="bg-slate-900 px-3 pb-2 text-[11px] text-slate-400">{status}</div>
      {(autoSaveInfo || hasAutoSnapshot) && (
        <div className="bg-slate-900 px-3 pb-2 text-[11px] text-slate-500">
          🕒 {autoSaveInfo || "自動保存スナップショットがあります（Restore で復元できます）"}
        </div>
      )}
      {guest === "alpine" && guiAuto && (
        <div className="bg-slate-900 px-3 pb-2 text-[11px] leading-relaxed text-slate-500">
          GUI 自動セットアップ有効：初回は起動後に apk で X 一式と Dillo を入れて X を起動し、その状態を
          スナップショットに自動保存します。次回以降はスナップショット復元で起動するため、
          Dillo の Cookie・プロファイルは「スナップショット保存時点」のものが戻ります
          （ゲストは RAM 動作なので、スナップショット以外の変更は再起動で消えます）。
          ブラウザは v86 で現実的に動く軽量な Dillo です（モダンな JS サイトは表示できません）。
          {guiPhase && <div className="mt-1 text-sky-300">{guiPhase}</div>}
        </div>
      )}

      {/* screen + serial console */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-40 flex-1 items-start justify-center overflow-auto bg-black p-1">
          {/* v86 expects this exact structure inside screen_container */}
          <div ref={screenRef}>
            <div style={{ whiteSpace: "pre", font: "14px monospace", lineHeight: "14px" }} />
            <canvas style={{ display: "none" }} />
          </div>
        </div>
        <div className="flex h-48 shrink-0 flex-col border-t border-white/10 lg:h-auto lg:w-[380px] lg:border-l lg:border-t-0">
          <div className="bg-slate-900 px-2 py-1 text-[11px] text-slate-400">
            Serial console (ttyS0) — Alpine gives you a root shell here too (autologin);
            the legacy Buildroot guest has no serial shell, use its VGA screen.
          </div>
          <div ref={termRef} className="min-h-0 flex-1" />
        </div>
      </div>
    </div>
  );
}
