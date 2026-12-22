/**
 * Web OS Linux host page (unkernel, 2026-12-04).
 *
 * Served ONLY on the proxy origin, next to proxy-host.html, and
 * embedded by the shell's Linux app in an iframe. Everything that
 * must not live in the shell origin lives here:
 *
 *  - the unkernel Wasm Linux kernel (Linux 7.x compiled to
 *    WebAssembly; JS SDK MIT, kernel GPL-2.0 — see /linux/licenses/),
 *    executed one of two ways, chosen by the shell's CPU setting:
 *    INLINE on this page's thread (1 CPU, the default) with the
 *    distro image reassembled from its split parts (Pages' 25 MiB
 *    file limit) by a custom BlockDevice (./partsDisk.ts); or, for
 *    2+ CPUs, in a dedicated WORKER with the SMP kernel
 *    (createKernel({ worker: true, cpus })) — CPU threads block
 *    waiting on each other, which a page's main thread may not do,
 *    and worker mode takes JSON specs only, so the distro is the
 *    single Range-served image the web-os-linux-img Worker stitches
 *    from the same parts, and the data disk / network go in as
 *    specs with the same identity as the inline path's. The worker
 *    path needs this document to be cross-origin isolated: this
 *    origin adds COOP: same-origin to the host document (see
 *    proxy-host.headers) AND the embedding shell delegates with the
 *    iframe's allow="cross-origin-isolated" — both are required
 *    (measured 2026-12-05). Any failure or degradation of the
 *    worker path falls back to the inline boot, so Linux itself
 *    always starts.
 *  - the distro images under /linux/distros/ (Debian 13 default,
 *    Alpine as the lightweight option), reassembled from 8 MiB
 *    parts;
 *  - the persistent data disk (IndexedDB on THIS origin via the
 *    SDK's CowDisk): /data on the guest, per-distro state under
 *    /data/distros/<name>/, so switching distros does not erase the
 *    other one's files. Note the browser partitions this origin's
 *    storage per embedding (shell) origin, so each Web OS flavor
 *    sees its own disk;
 *  - the Wisp networking backend. Endpoints arrive from the shell
 *    at init (the same host-flavor URLs the browser proxy uses);
 *    the gate token is minted HERE (this origin gets a token-only
 *    gate session, exactly like proxy-host) and attached with
 *    gateConnectUrl(). Gate tokens live ~30 minutes, so the backend
 *    wrapper below re-mints and swaps its inner wispBackend for new
 *    connections on a timer and after a failed connect.
 *
 * Protocol (see lib/linuxBridge.ts for the shell side): messages
 * carry ns "webos-linux" and the session nonce from the iframe URL
 * hash (#webosLinux=<nonce>); the parent origin is verified against
 * the same allowlist proxy-host uses before any command is accepted.
 * Nothing is exposed on `window`; all state is module scope.
 */
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  bundledBoot,
  checkSupport,
  createKernel,
  domButtonToLinux,
  domCodeToLinux,
  gzipBlob,
  importDataDisk,
  loadKernelModule,
  openDataDisk,
  resetDataDisk,
  webCpuBlocker,
  wispBackend,
  type CowDisk,
  type DataDiskSpec,
  type DiskSpec,
  type KernelHandle,
  type NetBackend,
  type NetConnection,
  type NetConnectionEvents,
  type NetSpec,
  type Pty,
} from "unkernel/web";
import { ensureGate, gateConnectUrl } from "../lib/proxyGate";
import { PartsDisk, type DistrosManifest } from "./partsDisk";
import { createStreamLink, createWland, type Wland } from "wland/client";
import wlandWasmUrl from "wland/wland.wasm?url";

const PARENT_ORIGINS = new Set([
  "https://web-os-8z3.pages.dev",
  "https://iexp6066q94yj0cwbmnrtltay.pages.dev",
  "https://ty0sz5mlwa3s6402p1shyuqtq.pages.dev",
  "https://i8simgsy86wsncnng61o2v8pj.pages.dev",
  "https://qbr7z6h9vvop1415ojbox6k8k.pages.dev",
  "https://1ld6dxueab30cuj7zw0x67d8a.pages.dev",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:8088",
]);

const DATA_DISK_NAME = "webos-linux";
const DATA_DISK_VERSION = "v1";
// 4 GiB sparse COW (was 2 GiB until the desktop landed: the GNOME
// package set alone needs ~1.2 GiB of the upper layer). Sparse, so
// shell-only users pay nothing for the headroom; existing disks are
// grown by openDataDisk, never shrunk.
const DATA_DISK_SIZE = 4096 * 1024 * 1024;
const GATE_REFRESH_MS = 20 * 60 * 1000; // gate tokens live ~30 min
/* Whether the first-time desktop setup has completed on this
 * device's data disk, as last observed by runDesktop() (which
 * re-derives it from the guest's real marker file on every boot
 * and corrects the flag, so a stale value costs at most one
 * wrong-mode boot). Stored on THIS origin, whose storage is
 * partitioned per embedding shell origin exactly like the
 * IndexedDB data disk, so flag and disk always travel together.
 * While setup is pending, boot() stays on the inline path even
 * when multicore is configured: the worker boot bakes the gate
 * URLs into its net spec and cannot re-mint the ~30-minute gate
 * token mid-session, so an hour-class setup download is
 * guaranteed to lose its network partway (measured failure,
 * 2026-12-07). Storage may be unavailable (blocked cookies etc.);
 * every access is guarded and "unknown" reads as pending, which
 * is the safe direction (inline boot). */
const SETUP_DONE_KEY = `webos.linux.desktopSetupDone.${DATA_DISK_NAME}.${DATA_DISK_VERSION}`;
function setupDoneFlag(): boolean {
  try {
    return localStorage.getItem(SETUP_DONE_KEY) === "1";
  } catch {
    return false;
  }
}
function setSetupDoneFlag(done: boolean): void {
  try {
    if (done) localStorage.setItem(SETUP_DONE_KEY, "1");
    else localStorage.removeItem(SETUP_DONE_KEY);
  } catch {
    /* storage unavailable — the flag simply stays unknown */
  }
}
// The single-file, Range-capable view of the distro images (parts
// stitched by a dedicated Worker), used as the distro spec of the
// multicore worker boot. See apps/linux-img-worker. The base URL
// is NOT a constant here (2026-12-08): it arrives in the init
// config from the shell, which receives it inside its gated
// endpoint map, so the address appears in no shipped bundle. When
// it is absent the SMP boot is skipped and the inline boot (whose
// images are this origin's own split parts) runs instead.

interface InitConfig {
  distro: string;
  memoryMiB: number;
  /** Guest CPU cores: 1 = inline boot; 2+ = SMP worker boot. */
  cpus: number;
  network: boolean;
  endpoints: string[];
  /** Distro image Worker base for the SMP boot (see above); null
   *  when the shell's gate session carried none. */
  imgBase: string | null;
  /** Entitlement token mirrored from the shell (see the init
   * handler); null when the device holds none. */
  rxToken: string | null;
  /** Desktop framebuffer size from the shell's preset (Wave 3). */
  resolution: { width: number; height: number } | null;
  /** Ubuntu-style GNOME desktop on the Debian guest (Debian only). */
  desktop: boolean;
  /**
   * eatmydata speedup for package operations on the Debian guest
   * (opt-in from the shell settings; see the guest scripts below).
   */
  eatmydata: boolean;
}

const nonce = new URLSearchParams(location.hash.slice(1)).get("webosLinux") ?? "";
let parentOrigin: string | null = null;

function post(type: string, extra: Record<string, unknown> = {}): void {
  if (!parentOrigin) return;
  window.parent.postMessage({ ns: "webos-linux", type, nonce, ...extra }, parentOrigin);
}

/* ---------------- terminal + overlay ---------------- */

const termEl = document.getElementById("term")!;
const overlayEl = document.getElementById("overlay")!;
const overlayTitle = document.getElementById("overlay-title")!;
const overlayText = document.getElementById("overlay-text")!;
const overlaySpinner = document.getElementById("overlay-spinner")!;
const overlayAction = document.getElementById("overlay-action") as HTMLButtonElement;

const term = new Terminal({
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  fontSize: 13,
  cursorBlink: true,
  scrollback: 5000,
  theme: {
    background: "#0b0e14",
    foreground: "#d6deeb",
    cursor: "#58a6ff",
    selectionBackground: "#26456e",
  },
});
const fitAddon = new FitAddon();
term.loadAddon(fitAddon);
term.open(termEl);

function showOverlay(title: string, text: string, opts: { spinner?: boolean; action?: string } = {}): void {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  overlaySpinner.style.display = opts.spinner ? "" : "none";
  if (opts.action) {
    overlayAction.textContent = opts.action;
    overlayAction.hidden = false;
  } else {
    overlayAction.hidden = true;
  }
  overlayEl.hidden = false;
}
function hideOverlay(): void {
  overlayEl.hidden = true;
}
overlayAction.addEventListener("click", () => location.reload());

/* ---------------- desktop view (Ubuntu-style GNOME) ----------------
 *
 * When the shell enables the desktop for the Debian guest, the kernel
 * is created with a display (kwfb framebuffer + kwinput evdev
 * devices). The guest runs Xorg on /dev/fb0 with a GNOME session
 * themed after Ubuntu Desktop (see the guest scripts at the bottom of
 * this file). This page shows the guest framebuffer on a canvas and
 * forwards pointer / keyboard input through vm.evdev. The terminal
 * stays alive underneath; the shell switches views with "set-view".
 */

const deskEl = document.getElementById("desk")!;
const screenEl = document.getElementById("screen") as HTMLCanvasElement;
const screenCtx = screenEl.getContext("2d", { alpha: false });
const appsEl = document.getElementById("apps")!;
appsEl.tabIndex = 0;
const appsNoteEl = document.getElementById("apps-note");

type ViewName = "terminal" | "desktop" | "apps";
let view: ViewName = "terminal";
let desktopEnabled = false;
/** eatmydata speedup setting for this boot (Debian guest only). */
let eatmydataEnabled = false;
let framePumpId = 0;
let lastFrameW = 0;
let lastFrameH = 0;

/**
 * The wanted framebuffer size (Wave 3 presets). Still deliberately
 * NOT tracking the container size: the guest's X server maps
 * /dev/fb0 once at startup, and resizing the kwfb mode afterwards
 * desyncs that mapping (X keeps painting into the old geometry
 * while frame() reads the new, black buffer — measured in
 * production as a permanently black desktop). The canvas is
 * CSS-scaled to the window instead; pointer input is normalized,
 * so it stays accurate at any window size. A preset chosen before
 * boot (init) is therefore the REAL guest resolution; a preset
 * changed mid-session is handed to the kernel via
 * updateDisplaySize(), which kwfb only takes at the next first
 * open of /dev/fb0 — i.e. it applies from the next desktop start,
 * and setResolution() tells the shell exactly that.
 */
let desiredDeskSize = { width: 1024, height: 640 };

function deskSize(): { width: number; height: number } {
  return { ...desiredDeskSize };
}

function setResolution(width: number, height: number): void {
  const w = Math.min(3840, Math.max(320, Math.floor(width)));
  const h = Math.min(2400, Math.max(200, Math.floor(height)));
  desiredDeskSize = { width: w, height: h };
  try {
    vm?.updateDisplaySize({ width: w, height: h });
  } catch {
    /* no display this boot — the size applies at the next boot */
  }
  post("status", {
    stage: "resolution",
    text: `解像度を ${w}×${h} に設定しました（デスクトップ表示中に変えた場合は、次回のデスクトップ起動から反映されます）`,
  });
}

let frameImg: ImageData | null = null;
let frameU32: Uint32Array | null = null;
let lastFrameAt = 0;
const FRAME_MIN_MS = 33; // ~30fps: plenty for a desktop, halves the CPU/GC load

function pumpFrames(now: number): void {
  if (view !== "desktop" || !vm) {
    framePumpId = 0;
    return;
  }
  framePumpId = requestAnimationFrame(pumpFrames);
  if (now - lastFrameAt < FRAME_MIN_MS) return;
  lastFrameAt = now;
  try {
    const f = vm.frame();
    if (f && screenCtx) {
      if (f.width !== lastFrameW || f.height !== lastFrameH || !frameImg || !frameU32) {
        lastFrameW = f.width;
        lastFrameH = f.height;
        screenEl.width = f.width;
        screenEl.height = f.height;
        // Allocated once per resolution and reused every frame —
        // per-frame ImageData/typed-array churn was ~156MB/s of garbage.
        frameImg = screenCtx.createImageData(f.width, f.height);
        frameU32 = new Uint32Array(frameImg.data.buffer);
      }
      const src32 = new Uint32Array(f.data.buffer, f.data.byteOffset, f.data.byteLength >>> 2);
      // kwfb is XRGB: the 4th byte is unused padding and reads as 0,
      // which putImageData would treat as alpha (fully transparent,
      // i.e. a permanently black canvas). Force opaque, one word at a
      // time instead of one byte at a time.
      for (let i = 0; i < src32.length; i++) frameU32[i] = src32[i] | 0xff000000;
      screenCtx.putImageData(frameImg, 0, 0);
    }
  } catch {
    /* frame not ready yet */
  }
}

function setView(next: ViewName): void {
  if (next === "desktop" && !desktopEnabled) next = "terminal";
  // The wland apps view exists only on the Debian guest (the relay
  // ships in the Debian image); anywhere else it is the terminal.
  if (next === "apps" && currentDistro !== "debian") next = "terminal";
  view = next;
  const desk = view === "desktop";
  const apps = view === "apps";
  deskEl.hidden = !desk;
  appsEl.hidden = !apps;
  termEl.style.display = desk || apps ? "none" : "";
  if (desk) {
    if (!framePumpId) framePumpId = requestAnimationFrame(pumpFrames);
    screenEl.focus();
  } else {
    if (framePumpId) cancelAnimationFrame(framePumpId);
    framePumpId = 0;
    try {
      vm?.evdev?.releaseAll();
    } catch {
      /* ignore */
    }
    // In the apps view the keyboard belongs to the wland windows,
    // not to the (hidden) terminal.
    if (view === "terminal") term.focus();
    else appsEl.focus();
  }
  post("status", { stage: "view", text: "", view });
}

function canvasPos(e: PointerEvent): { x: number; y: number } {
  const r = screenEl.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width))),
    y: Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height))),
  };
}
screenEl.addEventListener("pointermove", (e) => {
  if (!vm?.evdev) return;
  const p = canvasPos(e);
  vm.evdev.moveTo(p.x, p.y);
});
screenEl.addEventListener("pointerdown", (e) => {
  if (!vm?.evdev) return;
  screenEl.focus();
  const p = canvasPos(e);
  vm.evdev.moveTo(p.x, p.y);
  const btn = domButtonToLinux(e.button);
  if (btn !== undefined) vm.evdev.tabletButton(btn, true);
  screenEl.setPointerCapture(e.pointerId);
  e.preventDefault();
});
screenEl.addEventListener("pointerup", (e) => {
  if (!vm?.evdev) return;
  const btn = domButtonToLinux(e.button);
  if (btn !== undefined) vm.evdev.tabletButton(btn, false);
  e.preventDefault();
});
screenEl.addEventListener("wheel", (e) => {
  if (!vm?.evdev) return;
  vm.evdev.tabletWheel(e.deltaY < 0 ? 1 : -1);
  e.preventDefault();
});
screenEl.addEventListener("contextmenu", (e) => e.preventDefault());
screenEl.addEventListener("keydown", (e) => {
  if (!vm?.evdev) return;
  const code = domCodeToLinux(e.code);
  if (code !== undefined) {
    vm.evdev.key(code, true);
    e.preventDefault();
  }
});
screenEl.addEventListener("keyup", (e) => {
  if (!vm?.evdev) return;
  const code = domCodeToLinux(e.code);
  if (code !== undefined) {
    vm.evdev.key(code, false);
    e.preventDefault();
  }
});
window.addEventListener("blur", () => {
  try {
    vm?.evdev?.releaseAll();
  } catch {
    /* ignore */
  }
});

function setStatus(stage: string, text: string): void {
  showOverlay("Linux を起動しています…", text, { spinner: true });
  post("status", { stage, text });
}

/* ---------------- wland apps view (Wave 2.5) ----------------
 *
 * Single GUI apps as windows on this page, via wland (the Wayland
 * compositor by the unkernel author; MPL-2.0 for the wasm core, MIT
 * for the client — see linux-assets/licenses/THIRD-PARTY.md). The
 * guest-side relay `wlandr` ships in the Debian image's kw layer
 * (/usr/lib/kw/wlandr, started on demand by the guest's `wland`
 * command); it serves the apps' Wayland socket and dials the host
 * on vsock port 1023. The compositor runs HERE (it needs a DOM),
 * reads each window's pixels straight from guest memory through
 * /dev/kwshm exports (the kernel is created with `shm: true` on
 * both boot paths), and manages the windows inside #apps.
 *
 * Lazy by construction: the vsock listener costs nothing and the
 * compositor (and its wasm) is only created when the relay first
 * dials — a session that never starts a Wayland app loads nothing
 * of wland beyond this module's glue. The GNOME desktop mode is
 * untouched and coexists; the views are mutually exclusive only in
 * what is shown.
 *
 * The data disk backend is deliberately NOT switched to opfs here:
 * opfs only works inside a dedicated worker, i.e. on the SMP boot
 * path, while the CPU setting lets a user boot the SAME disk inline
 * (1 CPU) afterwards — and a migrated disk is fenced off from the
 * idb path, so an inline boot would suddenly see an empty disk.
 * Keeping idb on both paths keeps every boot path able to open the
 * user's disk. wland does not depend on the disk backend (only on
 * vsock + kwshm), and its buffer source below uses read() (not the
 * in-place view) whenever the kernel's memory is not directly
 * visible, so it works on both boot paths as they are.
 */

const WLAND_VSOCK_PORT = 1023;
let wlandCompositor: Wland | null = null;
let wlandListener: { close(): void } | null = null;
let wlandStarting = false;

async function startWlandSession(handle: KernelHandle): Promise<void> {
  if (wlandCompositor || wlandStarting) return;
  const shm = handle.shm;
  const vsock = handle.vsock;
  if (!shm || !vsock) return; // kernel created without kwshm/vsock — no buffers to show
  wlandStarting = true;
  try {
    const listener = vsock.listen(WLAND_VSOCK_PORT);
    wlandListener = listener;
    const iter = listener[Symbol.asyncIterator]();
    // Wait for the relay's first dial (the guest's `wland` command
    // starts the relay when the first app launches). Until then this
    // costs one pending promise.
    const first = await iter.next();
    if (first.done || vm !== handle) return;
    const source = (async function* () {
      yield first.value;
      for (;;) {
        const n = await iter.next();
        if (n.done) return;
        yield n.value;
      }
    })();
    const compositor = await createWland({
      container: appsEl,
      wasm: wlandWasmUrl,
      link: createStreamLink(source),
      buffers: {
        open: (h) => {
          // kwshm is the only handle backend this host offers; a
          // procfd handle cannot be opened from here.
          if (h.kind !== "kwshm") throw new Error(`unsupported wland buffer handle: ${h.kind}`);
          return shm.openId(h.id);
        },
        view: (file, offset, length) => {
          try {
            return file.inPlace ? file.views(offset, length) : null;
          } catch {
            return null; // EAGAIN: the guest is replacing the pages — read() copies instead
          }
        },
        read: async (file, offset, dst) => {
          dst.set(await file.read(offset, dst.length));
        },
        close: (file) => {
          void file.close().catch(() => undefined);
        },
      },
      onWindowsChange: () => {
        const wins = wlandCompositor?.windows() ?? [];
        if (appsNoteEl) appsNoteEl.style.display = wins.length > 0 ? "none" : "";
        post("status", {
          stage: "wland-windows",
          text: String(wins.length),
          note: wins[0]?.title ?? null,
        });
      },
    });
    if (vm !== handle) {
      compositor.dispose();
      return;
    }
    wlandCompositor = compositor;
  } catch (err) {
    console.warn("[webos-linux] wland session failed:", err);
  } finally {
    wlandStarting = false;
  }
}

function teardownWland(): void {
  try {
    wlandCompositor?.dispose();
  } catch {
    /* ignore */
  }
  wlandCompositor = null;
  try {
    wlandListener?.close();
  } catch {
    /* ignore */
  }
  wlandListener = null;
  if (appsNoteEl) appsNoteEl.style.display = "";
}

/**
 * Launcher catalog (Wave 2.5): the shell sends only an id from
 * this table — never a free-form command — so the bridge cannot be
 * turned into a shell by a stray message. `bin` is what
 * `command -v` probes, `pkg` is the apt package installed on
 * demand, `run` is the command the guest's `wland` launcher runs.
 */
const WLAND_APPS: Record<string, { bin: string; pkg: string; run: string; label: string }> = {
  foot: { bin: "foot", pkg: "foot", run: "foot", label: "Foot ターミナル" },
  chromium: { bin: "chromium", pkg: "chromium", run: "chromium", label: "Chromium" },
  firefox: { bin: "firefox", pkg: "firefox-esr", run: "firefox", label: "Firefox" },
  nautilus: { bin: "nautilus", pkg: "nautilus", run: "nautilus", label: "ファイル (Nautilus)" },
  gimp: { bin: "gimp", pkg: "gimp", run: "gimp", label: "GIMP" },
  texteditor: {
    bin: "gnome-text-editor",
    pkg: "gnome-text-editor",
    run: "gnome-text-editor",
    label: "テキストエディター",
  },
};

async function runWlandApp(id: string): Promise<void> {
  const app = WLAND_APPS[id];
  if (!app || !vm || !booted) return;
  const say = (text: string) => post("status", { stage: "wland-app", text });
  if (currentDistro !== "debian") {
    say("アプリ単体起動は Debian でのみ使えます");
    return;
  }
  try {
    // The relay and its launcher script live in the image's kw
    // layer; if they are absent there is nothing to start.
    const probe = await guestExec(
      "test -x /usr/lib/kw/wlandr && test -x /usr/lib/kw/bin/wland && echo OK || echo MISSING",
    );
    if (!probe.out.includes("OK")) {
      say("このイメージには wland リレーが含まれていないため、アプリ単体起動は使えません");
      return;
    }
    const have = await guestExec(`command -v ${app.bin} >/dev/null 2>&1 && echo OK || echo MISSING`);
    if (!have.out.includes("OK")) {
      say(`${app.label} をインストールしています…（初回のみ・数分かかります）`);
      const inst = await guestExec(
        `sudo -n apt-get update -qq && sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install -y ${app.pkg}`,
        900_000,
      );
      if (inst.code !== 0) {
        say(`${app.label} のインストールに失敗しました（ネットワーク接続を確認してください）`);
        return;
      }
    }
    say(`${app.label} を起動しています…`);
    // Detached: the exec channel must return at once; the relay
    // (started by the `wland` script if needed) keeps the app alive
    // and dials this page's listener, which brings the compositor
    // up and the window with it.
    await guestExec(`setsid nohup wland ${app.run} >/dev/null 2>&1 &`);
    setView("apps");
  } catch (err) {
    say(`起動に失敗しました: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/* ---------------- Wisp backend with gate-token refresh ---------------- */

class RefreshingWispBackend implements NetBackend {
  private inner: NetBackend;
  private refreshInFlight: Promise<void> | null = null;
  private timerId: number;

  constructor(private readonly endpoints: string[]) {
    this.inner = wispBackend(endpoints.map(gateConnectUrl));
    this.timerId = window.setInterval(() => void this.refresh(), GATE_REFRESH_MS);
  }

  private refresh(): Promise<void> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = (async () => {
        try {
          await ensureGate({ force: true });
          // Swap for NEW connections only: established streams keep
          // the old backend (closing it would drop them).
          this.inner = wispBackend(this.endpoints.map(gateConnectUrl));
        } catch {
          /* gate unreachable — keep the current backend */
        } finally {
          this.refreshInFlight = null;
        }
      })();
    }
    return this.refreshInFlight;
  }

  connect(addr: { host: string; port: number }, ev: NetConnectionEvents): NetConnection {
    let connected = false;
    let gotData = false;
    const wrapped: NetConnectionEvents = {
      onConnect: () => {
        connected = true;
        ev.onConnect();
      },
      onData: (data) => {
        gotData = true;
        ev.onData(data);
      },
      onEnd: () => ev.onEnd(),
      onDrain: () => ev.onDrain(),
      onClose: (error) => {
        // A connect that dies before any data with an error is the
        // signature of an expired gate token (the bridges reject the
        // upgrade): re-mint so the NEXT connect uses a fresh token.
        if (error && !connected && !gotData) void this.refresh();
        ev.onClose(error);
      },
    };
    return this.inner.connect(addr, wrapped);
  }

  udp(addr: { host: string; port: number }, ev: Parameters<NonNullable<NetBackend["udp"]>>[1]) {
    if (!this.inner.udp) return { send: () => undefined, close: () => undefined };
    return this.inner.udp(addr, ev);
  }

  lookup(name: string): Promise<string[]> {
    return this.inner.lookup(name);
  }

  ping(host: string, timeoutMs: number): Promise<boolean> {
    return this.inner.ping?.(host, timeoutMs) ?? Promise.resolve(false);
  }

  close(): void {
    window.clearInterval(this.timerId);
    this.inner.close?.();
  }
}

/* ---------------- boot ---------------- */

let vm: KernelHandle | null = null;
/** Distro of the current / last boot (package-list command, Wave 3). */
let currentDistro = "debian";
let pty: Pty | null = null;
let dataDisk: CowDisk | null = null;
let booting = false;
let booted = false;
// In-flight stopVm() from a fire-and-forget caller ("stop" message):
// boot() awaits it so a quick settings→boot round-trip cannot start a
// new VM while the previous one's stop() is still tearing down.
let stopping: Promise<void> | null = null;

new ResizeObserver(() => {
  try {
    fitAddon.fit();
  } catch {
    /* terminal not laid out yet */
  }
  if (pty) {
    try {
      pty.resize(term.cols, term.rows);
    } catch {
      /* pty already gone */
    }
  }
}).observe(termEl);

term.onData((data) => {
  if (pty) void pty.write(data).catch(() => undefined);
});

/** Display options shared by both boot paths (Debian desktop). */
function displayOpts() {
  return desktopEnabled
    ? {
        display: () => deskSize(),
        onDisplay: (mode: { width: number; height: number } | null) => {
          if (mode) {
            lastFrameW = mode.width;
            lastFrameH = mode.height;
            screenEl.width = mode.width;
            screenEl.height = mode.height;
          }
        },
      }
    : {};
}

/**
 * The classic boot: the kernel inline on this page's thread, the
 * distro image reassembled from its split parts by PartsDisk, the
 * data disk opened here, and the Wisp backend wrapped with
 * gate-token refresh. Used for 1 CPU (the default) and as the
 * automatic fallback for a multicore boot the environment cannot
 * do, so it must keep working exactly as before.
 */
async function bootInlineKernel(
  cfg: InitConfig,
  distroName: string,
  entry: DistrosManifest["distros"][string],
  manifest: DistrosManifest,
): Promise<{ handle: KernelHandle; note: string | null }> {
  setStatus("kernel", "Linux カーネルを読み込んでいます…");
  const module = await loadKernelModule("/linux/unkernel.wasm");
  const bootInfo = bundledBoot(module);

  let diskNote: string | null = null;
  const disks: CowDisk[] = [];
  if (bootInfo.datadisk) {
    setStatus("disk", "保存用ディスクを開いています…");
    try {
      dataDisk = await openDataDisk({
        template: bootInfo.datadisk,
        name: DATA_DISK_NAME,
        version: DATA_DISK_VERSION,
        size: DATA_DISK_SIZE,
        backend: "idb",
      });
    } catch {
      try {
        dataDisk = await openDataDisk({
          template: bootInfo.datadisk,
          name: DATA_DISK_NAME,
          version: DATA_DISK_VERSION,
          backend: "idb",
          mode: "snapshot",
        });
        diskNote =
          "保存用ディスクが別のタブ／ウィンドウで使用中のため、このセッションでの変更は保存されません。";
      } catch {
        dataDisk = null;
        diskNote = "この環境では保存用ディスクが使えないため、このセッションでの変更は保存されません。";
      }
    }
    if (dataDisk) disks.push(dataDisk);
  }

  const distroDisk = new PartsDisk(`/linux/distros/${distroName}/`, entry, manifest.partSize);
  distroDisk.onPartFetched = (fetched, total) => {
    // Parts keep arriving lazily while the guest runs (any first
    // read of a new image region fetches its part). The boot
    // overlay must only track progress until the shell is up —
    // re-showing it afterwards would bury the terminal/desktop
    // under a stale "downloading" screen.
    if (booted) return;
    const mb = (n: number) => `${(n / 1048576).toFixed(0)} MB`;
    setStatus(
      "download",
      distroName === "debian"
        ? `Debian 13 をダウンロードしています… ${mb(fetched)} / ${mb(total)}\n（初回のみ。ダウンロード後は端末内に保持され、次回からは速く起動します）`
        : `Alpine をダウンロードしています… ${mb(fetched)} / ${mb(total)}`,
    );
  };
  distroDisk.prefetchFirst();

  let net: NetBackend | undefined;
  if (cfg.network && cfg.endpoints.length > 0) {
    try {
      await ensureGate();
      net = new RefreshingWispBackend(cfg.endpoints);
    } catch {
      /* gate unreachable — boot without networking */
    }
  }

  setStatus("boot", "Linux を起動しています…");
  const handle = await createKernel({
    kernel: module,
    distro: distroDisk,
    disks,
    net,
    // shm (Wave 2.5): /dev/kwshm, through which the wland relay
    // exports each app window's buffer to the page-side compositor.
    // Harmless for sessions that never start a Wayland app.
    shm: true,
    memoryMiB: cfg.memoryMiB,
    ...displayOpts(),
    log: (msg) => console.debug("[unkernel]", msg),
  });
  return { handle, note: diskNote };
}

/**
 * The multicore boot (cpus >= 2): the SMP kernel in a dedicated
 * worker — createKernel({ worker: true, cpus }) — which the SDK
 * requires for CPU threads in a browser (a CPU blocks waiting for
 * another, which a page's main thread may not do; this document is
 * cross-origin isolated, see proxy-host.headers). Worker mode takes
 * specs only, so:
 *  - the distro is the single Range-served image the
 *    web-os-linux-img Worker stitches from the same parts
 *    ({ kind: "http" });
 *  - the data disk is a DataDiskSpec with the SAME name / version /
 *    size as the inline path's openDataDisk, so the persisted disk
 *    and its contents are shared between the two boot paths;
 *  - the network is a wisp NetSpec carrying the gate URLs minted at
 *    boot. Unlike the inline path's RefreshingWispBackend it cannot
 *    re-mint mid-session, so in a multicore session NEW connections
 *    start failing once the gate token expires (~30 min);
 *    established connections are unaffected.
 * Returns null whenever the environment cannot do it (not
 * cross-origin isolated, the image Worker unreachable, the disk
 * unusable in both modes, or the SDK reporting fewer CPUs than
 * asked): the caller then boots inline, so Linux always starts.
 */
async function bootSmpKernel(
  cfg: InitConfig,
  distroName: string,
): Promise<{ handle: KernelHandle; note: string | null } | null> {
  // No image base in the init config (shell had no gate session):
  // the SMP boot has no distro source — decline so the caller
  // boots inline from this origin's split parts.
  if (!cfg.imgBase) return null;
  try {
    const blocker = webCpuBlocker({ worker: true });
    if (blocker) {
      console.warn("[webos-linux] SMP unavailable here:", blocker);
      return null;
    }
    setStatus("kernel", "Linux カーネルを読み込んでいます…");
    const module = await loadKernelModule("/linux/unkernel.wasm", { smp: true });
    const bootInfo = bundledBoot(module);

    let net: NetSpec | undefined;
    if (cfg.network && cfg.endpoints.length > 0) {
      try {
        await ensureGate();
        net = {
          kind: "net",
          backend: { kind: "wisp", servers: cfg.endpoints.map(gateConnectUrl) },
        };
      } catch {
        /* gate unreachable — boot without networking */
      }
    }

    // Mirror the inline path's disk fallback: persistent first,
    // then the memory-only snapshot of the saved disk (another tab
    // owns it). Without a bundled data disk template there is no
    // disk at all and the loop runs once with an empty spec list.
    const modes: Array<"persistent" | "snapshot"> = bootInfo.datadisk
      ? ["persistent", "snapshot"]
      : ["persistent"];
    for (const mode of modes) {
      const disks: DiskSpec[] = [];
      if (bootInfo.datadisk) {
        const spec: DataDiskSpec = {
          kind: "data",
          template: "bundled",
          name: DATA_DISK_NAME,
          version: DATA_DISK_VERSION,
          size: DATA_DISK_SIZE,
          backend: "idb",
          mode,
        };
        disks.push(spec);
      }
      let handle: KernelHandle;
      try {
        setStatus("boot", "Linux を起動しています…");
        handle = await createKernel({
          kernel: module,
          worker: true,
          cpus: cfg.cpus,
          memoryMiB: cfg.memoryMiB,
          distro: { kind: "http", url: `${cfg.imgBase}/${distroName}` },
          disks,
          net,
          shm: true, // Wave 2.5: kwshm for the wland compositor (see inline boot)
          ...displayOpts(),
          log: (msg) => console.debug("[unkernel]", msg),
        });
      } catch (err) {
        console.warn(`[webos-linux] SMP createKernel failed (disk mode: ${mode}):`, err);
        continue;
      }
      // cpuLimit is the SDK's definitive "fewer CPUs than asked"
      // signal; poll briefly because a worker's stats arrive by
      // message. A degraded worker boot would silently trade away
      // the inline path's download progress and Wisp token refresh
      // for nothing, so degradation falls back too.
      let cpus = 0;
      let limited = false;
      for (let i = 0; i < 10; i++) {
        try {
          const st = handle.stats();
          cpus = st.cpus;
          limited = !!st.cpuLimit;
        } catch {
          /* stats not in yet */
        }
        if (cpus >= cfg.cpus || limited) break;
        await sleepMs(500);
      }
      if (limited || (cpus > 0 && cpus < cfg.cpus)) {
        console.warn(
          `[webos-linux] SMP degraded (cpus: ${cpus}/${cfg.cpus}), falling back to inline`,
        );
        try {
          await handle.stop();
        } catch {
          /* already gone */
        }
        return null;
      }
      const got = cpus > 0 ? cpus : cfg.cpus;
      const diskNote =
        mode === "snapshot" && bootInfo.datadisk
          ? "保存用ディスクが別のタブ／ウィンドウで使用中のため、このセッションでの変更は保存されません。"
          : null;
      return {
        handle,
        note: `${got} コア（マルチコア）で起動しました${diskNote ? `\n${diskNote}` : ""}`,
      };
    }
    return null;
  } catch (err) {
    console.warn("[webos-linux] SMP boot failed, falling back to inline:", err);
    return null;
  }
}

async function boot(cfg: InitConfig): Promise<void> {
  if (stopping) {
    await stopping;
    stopping = null;
  }
  if (booting || booted) return;
  booting = true;
  term.reset();
  try {
    setStatus("support", "ブラウザの対応状況を確認しています…");
    const support = await checkSupport();
    if (!support.ok) {
      const text =
        "このブラウザでは Linux を実行できません。\n" +
        "対応ブラウザ: Chrome / Edge 137以降、Firefox 153以降、Safari 27以降" +
        "（JavaScript Promise Integration / JSPI が必要です）。\n" +
        support.problems.join("\n");
      showOverlay("このブラウザは未対応です", text);
      post("status", { stage: "unsupported", text });
      return;
    }

    setStatus("manifest", "ディストリビューション情報を読み込んでいます…");
    const manifestRes = await fetch("/linux/distros.json", { cache: "no-store" });
    if (!manifestRes.ok) throw new Error(`distros.json: HTTP ${manifestRes.status}`);
    const manifest = (await manifestRes.json()) as DistrosManifest;
    const entry = manifest.distros[cfg.distro] ?? manifest.distros.debian;
    if (!entry) throw new Error("no distro image available");
    const distroName = manifest.distros[cfg.distro] ? cfg.distro : "debian";

    desktopEnabled = cfg.desktop && distroName === "debian";
    eatmydataEnabled = cfg.eatmydata && distroName === "debian";
    currentDistro = distroName;
    if (cfg.resolution) {
      desiredDeskSize = {
        width: Math.min(3840, Math.max(320, Math.floor(cfg.resolution.width))),
        height: Math.min(2400, Math.max(200, Math.floor(cfg.resolution.height))),
      };
    }

    // Multicore (cpus >= 2) tries the SMP worker boot first; ANY
    // failure or degradation returns null and the inline boot below
    // runs instead, so this choice can never break startup.
    // Exception: while the first-time desktop setup is still
    // pending, the SMP boot is not attempted at all. The worker
    // path cannot re-mint the ~30-minute gate token mid-session
    // (see bootSmpKernel), and the setup's download phase runs
    // far longer than that, so a multicore setup session is
    // guaranteed to die partway (measured 2026-12-07: every apt
    // fetch failing with "Unable to connect" from some point on,
    // nothing installed). The inline path re-mints on a timer,
    // and the guest setup script retries around any remaining
    // gap. Once runDesktop() has seen the guest's installed
    // marker it records that here, and the configured core count
    // applies again from the next boot.
    const setupPending = desktopEnabled && !setupDoneFlag();
    let note: string | null = null;
    let handle: KernelHandle | null = null;
    if (cfg.cpus > 1 && setupPending) {
      note =
        "デスクトップの初回セットアップが終わるまでは、接続を維持できる通常モード（1コア）で起動します。セットアップ完了後は、設定したコア数で起動します。";
    }
    if (cfg.cpus > 1 && !setupPending) {
      const smp = await bootSmpKernel(cfg, distroName);
      if (smp) {
        handle = smp.handle;
        note = smp.note;
      } else {
        note = "マルチコアで起動できなかったため、通常モード（1コア）で起動しました";
      }
    }
    if (!handle) {
      const inl = await bootInlineKernel(cfg, distroName, entry, manifest);
      handle = inl.handle;
      if (inl.note) note = note ? `${note}\n${inl.note}` : inl.note;
    }
    vm = handle;
    vm.onOutput((chunk) => console.debug("[guest console]", chunk));

    setStatus("shell", "シェルを起動しています…");
    try {
      fitAddon.fit();
    } catch {
      /* ignore */
    }
    pty = await vm.spawn(undefined, undefined, { cols: term.cols, rows: term.rows });
    booted = true;
    hideOverlay();
    post("status", { stage: "booted", text: "", note });
    // Wave 2.5: arm the wland listener (Debian only — the relay
    // ships in that image). It waits idle until the guest's `wland`
    // command first dials in, so this costs nothing for sessions
    // that never start a GUI app.
    if (distroName === "debian") void startWlandSession(handle);
    term.focus();
    if (distroName === "debian") void runEatmydataProvision();
    if (desktopEnabled) void runDesktop();

    void pty.output
      .pipeTo(
        new WritableStream<Uint8Array>({
          write: (chunk) => {
            term.write(chunk);
          },
        }),
      )
      .catch(() => undefined);
    void pty.ended.then(() => {
      if (!vm) return;
      showOverlay("シェルが終了しました", "ログインシェルが終了しました。再起動すると新しいシェルが開きます。", {
        action: "再起動",
      });
      post("status", { stage: "exited", text: "シェルが終了しました" });
    });
    void vm.exited.then((info) => {
      if (booted) {
        showOverlay("Linux が終了しました", `終了コード: ${info.code}\n再起動すると新しいセッションが始まります。`, {
          action: "再起動",
        });
        post("status", { stage: "exited", text: "Linux が終了しました" });
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    showOverlay("起動に失敗しました", `${message}\n再起動してもう一度試してください。`, { action: "再起動" });
    post("status", { stage: "error", text: message });
  } finally {
    booting = false;
  }
}

async function stopVm(): Promise<void> {
  const current = vm;
  vm = null;
  pty = null;
  booted = false;
  desktopRunning = false;
  teardownWland();
  if (framePumpId) cancelAnimationFrame(framePumpId);
  framePumpId = 0;
  if (view !== "terminal") setView("terminal");
  if (current) {
    try {
      await current.stop();
    } catch {
      /* already gone */
    }
  }
}

async function resetDisk(): Promise<void> {
  await stopVm();
  // The fresh disk has no desktop setup on it, whatever the flag
  // last said (see SETUP_DONE_KEY).
  setSetupDoneFlag(false);
  dataDisk = null;
  try {
    await resetDataDisk({ name: DATA_DISK_NAME, version: DATA_DISK_VERSION, backend: "idb" });
    post("status", { stage: "reset-done", text: "" });
  } catch (err) {
    post("status", { stage: "error", text: err instanceof Error ? err.message : String(err) });
  }
}

/* ---------------- desktop guest scripts ----------------
 *
 * Written into the guest (as root) on every desktop boot, so the
 * on-disk copy always matches this build. The desktop itself is
 * Debian 13's GNOME 48 (gnome-shell / gnome-session) themed after
 * Ubuntu Desktop with packages that DO exist in Debian: the Yaru
 * theme family (yaru-theme-gtk / -icon / -gnome-shell / -sound, the
 * Ubuntu community theme), fonts-ubuntu (Debian non-free), and
 * dash-to-dock configured the Ubuntu Dock way (left, full height,
 * always visible). There is no ubuntu-desktop metapackage, Unity or
 * Ubuntu Dock package in Debian — the shell app says so plainly.
 */

const DESKTOP_DIR = "/usr/local/share/webos-desktop";

const DESKTOP_PACKAGES = [
  "gnome-shell", "gnome-session", "gnome-settings-daemon",
  "gnome-control-center", "gnome-terminal", "nautilus", "dbus-x11",
  "xserver-xorg-core", "xserver-xorg-video-fbdev",
  "xserver-xorg-input-evdev", "x11-xserver-utils",
  "gnome-shell-extension-dashtodock", "gnome-shell-extension-user-theme",
  "yaru-theme-gtk", "yaru-theme-icon", "yaru-theme-gnome-shell",
  "yaru-theme-sound", "fonts-ubuntu", "gnome-tweaks", "python3",
].join(" ");

const SETUP_SH = `#!/bin/sh
# Web OS desktop setup (root, run once; marker file at the end).
#
# Why this script retries as a whole: the download phase moves
# several hundred MB through the Wisp network, whose gate token
# lives ~30 minutes, while the full install is an hour-class job
# (~570 packages). A single apt pass can therefore outlive the
# connection it started on — observed in the field as every fetch
# failing with "Unable to connect to deb.debian.org:80" partway
# through, after which the run collapsed (adduser itself never
# landed, so the defensive user/group creation failed too, and
# nothing was installed). So the sequence below is one attempt(),
# retried as a whole: apt reuses the .deb cache and the dpkg
# state of every earlier attempt, so each pass resumes where the
# last one stopped and the setup converges as long as
# connectivity comes back between attempts. (The host also keeps
# setup on its token-refreshing boot path until the marker
# exists; the retries here cover the remaining gaps — a Wisp
# drop, a frozen tab thawing, a slow mirror.)
export DEBIAN_FRONTEND=noninteractive
DIR=${DESKTOP_DIR}
mkdir -p "$DIR"
OPTS=""
if [ -f "$DIR/apt-proxy" ]; then
  P=$(cat "$DIR/apt-proxy")
  OPTS="-o Acquire::http::Proxy=$P -o Acquire::https::Proxy=$P"
fi
# Fail a dead connection fast and let apt retry each file a few
# times; without timeouts one wedged connection can hang a pass
# for many minutes.
OPTS="$OPTS -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30"
# fonts-ubuntu is in Debian's non-free component.
sed -i 's/^Components: main$/Components: main non-free/' /etc/apt/sources.list.d/debian.sources || true
attempt() {
  # eatmydata (opt-in from the Web OS settings; the host writes
  # the flag file $DIR/eatmydata when the user enabled it):
  # prefixing package operations with eatmydata makes
  # fsync/fdatasync no-ops, so the install below skips the
  # disk-sync waits. If the package is already installed (the
  # boot-time provision installs it), use it from the very first
  # command; otherwise bootstrap it right after the first
  # apt-get update (it is tiny) and wrap everything after that.
  # If the bootstrap fails, setup simply proceeds unwrapped —
  # the speedup is best-effort, never a hard dependency.
  EAT=""
  if [ -f "$DIR/eatmydata" ] && command -v eatmydata >/dev/null 2>&1; then
    EAT="eatmydata"
  fi
  # If a previous setup attempt was interrupted mid-dpkg (browser
  # closed, machine slept), finish pending configuration first so
  # the install below can proceed — setup is resumable by design.
  $EAT dpkg --configure -a || true
  $EAT apt-get update $OPTS || return 1
  if [ -f "$DIR/eatmydata" ] && [ -z "$EAT" ]; then
    apt-get install -y --no-install-recommends $OPTS eatmydata || true
    if command -v eatmydata >/dev/null 2>&1; then
      EAT="eatmydata"
    fi
  fi
  # Do not abort on install errors yet: an interrupted earlier
  # attempt (or one bad postinst) must go through the repair
  # passes below before success is judged. --fix-missing lets
  # apt install everything it DID fetch instead of stopping at
  # the first hole; the completeness gate at the end of the
  # attempt decides whether that was enough.
  $EAT apt-get install -y --no-install-recommends --fix-missing $OPTS ${DESKTOP_PACKAGES} || true
  # polkitd's sysusers step can be lost if an install is
  # interrupted (or if adduser itself never landed); without the
  # group its postinst fails and blocks gnome-shell's own
  # configuration. Recreate defensively, then finish any pending
  # configuration before declaring success.
  getent group polkitd >/dev/null || addgroup --system polkitd || true
  getent passwd polkitd >/dev/null || adduser --system --ingroup polkitd --home /run/polkit-1 --no-create-home --disabled-login polkitd || true
  $EAT dpkg --configure -a || true
  $EAT apt-get install -f -y $OPTS || true
  $EAT dpkg --configure -a || true
  # A hard kill mid-dpkg (browser closed, host reboot) can leave
  # a package flagged "reinstreq" (very bad inconsistent state);
  # only a reinstall clears it, and it blocks everything
  # depending on it.
  BROKEN=$(dpkg-query -W -f='\${Package} \${db:Status-Abbrev}\n' 2>/dev/null | awk 'substr($2, 3, 1) == "R" { print $1 }')
  if [ -n "$BROKEN" ]; then
    echo "reinstalling interrupted packages: $BROKEN"
    $EAT apt-get install -y --reinstall $OPTS $BROKEN || true
    $EAT dpkg --configure -a || true
  fi
  [ -x /usr/bin/gnome-shell ] || return 1
  # Success only when EVERY requested package is actually
  # installed and dpkg's audit is completely clean; otherwise
  # the attempt counts as unfinished and the loop (or, failing
  # that, the next boot) resumes where this left off.
  MISSING=""
  for p in ${DESKTOP_PACKAGES}; do
    dpkg-query -W -f='\${Status}' "$p" 2>/dev/null | grep -q "install ok installed" || MISSING="$MISSING $p"
  done
  if [ -n "$MISSING" ]; then
    echo "packages not installed yet:$MISSING"
    return 1
  fi
  if dpkg --audit | grep -q .; then
    echo "dpkg audit not clean yet"
    return 1
  fi
  return 0
}
N=0
while [ $N -lt 10 ]; do
  N=$((N + 1))
  echo "SETUP_ATTEMPT $N"
  if attempt; then
    # The downloaded .deb cache is dead weight on the data disk.
    apt-get clean || true
    touch "$DIR/installed"
    echo SETUP_DONE
    exit 0
  fi
  echo "setup attempt $N did not finish; retrying in 45s (progress so far is kept)"
  sleep 45
done
echo "setup did not complete after $N attempts; the next boot resumes it"
exit 1
`;

/* eatmydata for package operations AFTER setup (interactive apt).
 *
 * The host writes this script into the guest on every Debian boot
 * and runs it detached. It reconciles the guest with the shell's
 * eatmydata setting (state file $DIR/eatmydata, written by the
 * host): ON -> the eatmydata package is installed if needed and
 * /usr/local/bin/{apt,apt-get,dpkg} become thin wrappers that exec
 * the real tool through eatmydata (LD_PRELOAD is inherited by the
 * dpkg children apt spawns, so the whole package operation tree
 * skips fsync waits). /usr/local/bin precedes /usr/bin in PATH and
 * in sudo's secure_path, so interactive use — with or without
 * sudo — is covered, while apt's own internal absolute-path calls
 * are untouched. OFF -> only wrappers carrying our marker are
 * removed again. The scope is deliberately package operations
 * only: the desktop session and normal apps never run under
 * eatmydata.
 */
const EATMYDATA_APPLY_SH = `#!/bin/sh
# webos-eatmydata-apply — managed by the Web OS Linux host.
DIR=${DESKTOP_DIR}
MARKER="webos-eatmydata-wrapper"
OPTS=""
if [ -f "$DIR/apt-proxy" ]; then
  P=$(cat "$DIR/apt-proxy")
  OPTS="-o Acquire::http::Proxy=$P -o Acquire::https::Proxy=$P"
fi
wrap() {
  printf '#!/bin/sh\n# %s\nexec eatmydata %s "$@"\n' "$MARKER" "$2" > "/usr/local/bin/$1"
  chmod 755 "/usr/local/bin/$1"
}
unwrap() {
  f="/usr/local/bin/$1"
  if [ -f "$f" ] && grep -q "$MARKER" "$f" 2>/dev/null; then
    rm -f "$f"
  fi
}
if [ -f "$DIR/eatmydata" ]; then
  if ! command -v eatmydata >/dev/null 2>&1; then
    apt-get update $OPTS || true
    apt-get install -y --no-install-recommends $OPTS eatmydata || true
  fi
  if command -v eatmydata >/dev/null 2>&1; then
    wrap apt-get /usr/bin/apt-get
    wrap apt /usr/bin/apt
    wrap dpkg /usr/bin/dpkg
    echo APPLIED_ON
  else
    echo EATMYDATA_UNAVAILABLE
  fi
else
  unwrap apt-get
  unwrap apt
  unwrap dpkg
  echo APPLIED_OFF
fi
`;

const XORG_CONF = `Section "ServerFlags"
  Option "AutoAddDevices" "false"
  Option "AutoEnableDevices" "false"
EndSection
Section "Device"
  Identifier "fbdev"
  Driver "fbdev"
  Option "fbdev" "/dev/fb0"
EndSection
Section "Screen"
  Identifier "screen"
  Device "fbdev"
EndSection
Section "InputDevice"
  Identifier "keyboard"
  Driver "evdev"
  Option "Device" "/dev/input/event0"
EndSection
Section "InputDevice"
  Identifier "mouse"
  Driver "evdev"
  Option "Device" "/dev/input/event1"
EndSection
Section "InputDevice"
  Identifier "tablet"
  Driver "evdev"
  Option "Device" "/dev/input/event2"
EndSection
Section "ServerLayout"
  Identifier "layout"
  Screen "screen"
  InputDevice "keyboard" "CoreKeyboard"
  InputDevice "mouse" "CorePointer"
  InputDevice "tablet"
EndSection
`;

const SETTINGS_SH = `#!/bin/sh
# Ubuntu look, applied as the session user under the session bus.
gsettings set org.gnome.desktop.interface gtk-theme 'Yaru'
gsettings set org.gnome.desktop.interface icon-theme 'Yaru'
gsettings set org.gnome.desktop.interface cursor-theme 'Yaru'
gsettings set org.gnome.desktop.interface accent-color 'orange'
gsettings set org.gnome.desktop.interface font-name 'Ubuntu 11'
gsettings set org.gnome.desktop.interface monospace-font-name 'Ubuntu Mono 13'
gsettings set org.gnome.desktop.interface enable-animations false
gsettings set org.gnome.desktop.background picture-uri 'file://${DESKTOP_DIR}/wallpaper.png'
gsettings set org.gnome.desktop.background picture-uri-dark 'file://${DESKTOP_DIR}/wallpaper.png'
gsettings set org.gnome.desktop.background picture-options 'zoom'
gsettings set org.gnome.shell enabled-extensions "['dash-to-dock@micxgx.gmail.com', 'user-theme@gnome-shell-extensions.gcampax.github.com']"
gsettings set org.gnome.shell.extensions.user-theme name 'Yaru'
gsettings set org.gnome.shell favorite-apps "['org.gnome.Nautilus.desktop', 'org.gnome.Terminal.desktop', 'org.gnome.Settings.desktop', 'org.gnome.tweaks.desktop']"
gsettings set org.gnome.shell.extensions.dash-to-dock dock-position 'LEFT'
gsettings set org.gnome.shell.extensions.dash-to-dock extend-height true
gsettings set org.gnome.shell.extensions.dash-to-dock dock-fixed true
gsettings set org.gnome.shell.extensions.dash-to-dock intellihide false
gsettings set org.gnome.shell.extensions.dash-to-dock show-trash false
gsettings set org.gnome.shell.extensions.dash-to-dock click-action 'minimize-or-previews'
`;

const SESSION_SH = `#!/bin/sh
# GNOME session as the session user, components started directly.
# gnome-session itself is NOT used: in this guest it exits without a
# systemd user session (its accelerated GL probe also fails on the
# framebuffer X server). The shell, the settings daemons and the
# file manager are the same binaries a gnome-session would run.
# This script must stay in the foreground under su: the PAM/elogind
# session is anchored on the su process, and elogind deletes
# /run/user/1000 the moment that session leader exits.
export DISPLAY=:0
export XDG_RUNTIME_DIR=/run/user/1000
export XDG_SESSION_TYPE=x11
exec >>/home/user/webos-session.log 2>&1
echo "=== session $(date) ==="
dbus-run-session -- sh -c '${DESKTOP_DIR}/settings.sh; gnome-shell --x11 & sleep 12; for d in /usr/libexec/gsd-*; do [ -x "$d" ] && "$d" & done; nautilus --gapplication-service & wait'
`;

const START_SH = `#!/bin/sh
# Start Xorg on the kwfb framebuffer, then the GNOME session.
# This script is launched detached (nohup) by the host and STAYS
# ALIVE for the whole session: its su child is the PAM/elogind
# session leader, and the runtime dir /run/user/1000 only exists
# while that leader does.
DIR=${DESKTOP_DIR}
exec >>/home/user/webos-desktop.log 2>&1
echo "=== webos-desktop start $(date) ==="
cp "$DIR/xorg.conf.webos" /etc/X11/xorg.conf.webos
install -d -m 1777 /tmp/.ICE-unix
if [ ! -e /tmp/.X11-unix/X0 ]; then
  nohup Xorg :0 -config /etc/X11/xorg.conf.webos -novtswitch -nolisten tcp >/home/user/xorg.out 2>&1 &
  i=0
  while [ $i -lt 30 ]; do
    [ -e /tmp/.X11-unix/X0 ] && break
    sleep 1
    i=$((i + 1))
  done
fi
if [ ! -e /tmp/.X11-unix/X0 ]; then
  echo XORG_FAILED
  exit 1
fi
install -d -o user -g user -m 700 /run/user/1000
if [ ! -f "$DIR/wallpaper.png" ]; then
  python3 "$DIR/make-wallpaper.py" "$DIR/wallpaper.png" || true
fi
if pgrep -u user gnome-shell >/dev/null; then
  echo ALREADY_RUNNING
  exit 0
fi
echo STARTING_SESSION
su user -c "$DIR/session.sh"
echo SESSION_ENDED
`;

const WALLPAPER_PY = `#!/usr/bin/env python3
# Self-drawn Ubuntu-style wallpaper: deep aubergine gradient with a
# warm glow. Generated in-guest so no artwork ships with Web OS.
import struct, sys, zlib

W, H = 1024, 640
def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

TOP = (0x1F, 0x00, 0x16)
MID = (0x2C, 0x00, 0x1E)
BOT = (0x5E, 0x27, 0x50)
GLOW = (0xE9, 0x54, 0x20)
rows = []
for y in range(H):
    t = y / (H - 1)
    base = lerp(TOP, MID, min(1.0, t * 1.6)) if t < 0.55 else lerp(MID, BOT, (t - 0.55) / 0.45)
    row = bytearray()
    row.append(0)
    for x in range(W):
        dx = (x - W * 0.82) / (W * 0.55)
        dy = (y - H * 1.02) / (H * 0.75)
        d2 = dx * dx + dy * dy
        g = max(0.0, 1.0 - d2)
        g = g * g * 0.55
        r = int(base[0] + (GLOW[0] - base[0]) * g)
        gg = int(base[1] + (GLOW[1] - base[1]) * g)
        b = int(base[2] + (GLOW[2] - base[2]) * g)
        row += bytes((r, gg, b))
    rows.append(bytes(row))
raw = b"".join(rows)
def chunk(typ, data):
    c = struct.pack(">I", len(data)) + typ + data
    return c + struct.pack(">I", zlib.crc32(typ + data) & 0xFFFFFFFF)
png = (b"\\x89PNG\\r\\n\\x1a\\n"
       + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
       + chunk(b"IDAT", zlib.compress(raw, 6))
       + chunk(b"IEND", b""))
open(sys.argv[1], "wb").write(png)
print("wallpaper written", len(png))
`;

/* ---------------- desktop lifecycle ---------------- */

let desktopRunning = false;

async function guestExec(
  cmd: string,
  timeoutMs = 120_000,
): Promise<{ out: string; code: number | null }> {
  if (!vm) return { out: "", code: null };
  const current = vm;
  const r = await Promise.race([
    current.exec("sh", ["-c", cmd]),
    new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error("guest exec timeout")), timeoutMs),
    ),
  ]);
  return { out: (r.stdout || "").trimEnd(), code: r.exitCode };
}

function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  // Chunked like sw.js's encoder: spreading the whole byte array into
  // fromCharCode overflows the call stack on large inputs.
  let bin = "";
  const STEP = 0x8000;
  for (let i = 0; i < bytes.length; i += STEP) {
    bin += String.fromCharCode(...bytes.subarray(i, i + STEP));
  }
  return btoa(bin);
}

async function writeGuestFile(path: string, content: string, mode: string): Promise<void> {
  await guestExec(
    `echo ${b64(content)} | base64 -d | sudo -n tee ${path} >/dev/null && sudo -n chmod ${mode} ${path}`,
  );
}

/**
 * Mirror the shell's eatmydata setting into the guest as the flag
 * file the guest scripts check ($DESKTOP_DIR/eatmydata). Written on
 * every boot by both the desktop path (before setup runs) and the
 * terminal-only provision, always with the same value.
 */
async function syncEatmydataFlag(): Promise<void> {
  if (eatmydataEnabled) {
    await writeGuestFile(`${DESKTOP_DIR}/eatmydata`, "on\n", "644");
  } else {
    await guestExec(`sudo -n rm -f ${DESKTOP_DIR}/eatmydata`);
  }
}

let eatmydataProvisionRunning = false;

/**
 * Boot-time eatmydata reconciliation for the Debian guest (runs
 * whether or not the desktop is enabled): sync the flag file,
 * (re)write the apply script and run it detached — the first run
 * may need a full apt-get update + install over Wisp, which takes
 * minutes and must not block the terminal. Best effort: any
 * failure is retried on the next boot.
 */
async function runEatmydataProvision(): Promise<void> {
  if (eatmydataProvisionRunning || !vm) return;
  eatmydataProvisionRunning = true;
  try {
    await guestExec(`sudo -n mkdir -p ${DESKTOP_DIR}`);
    await syncEatmydataFlag();
    await writeGuestFile("/usr/local/bin/webos-eatmydata-apply", EATMYDATA_APPLY_SH, "755");
    await guestExec(
      "sudo -n sh -c 'nohup /usr/local/bin/webos-eatmydata-apply > /home/user/webos-eatmydata.log 2>&1 &'",
      60_000,
    );
  } catch {
    /* best effort — retried on the next boot */
  } finally {
    eatmydataProvisionRunning = false;
  }
}

async function writeDesktopScripts(): Promise<void> {
  await guestExec(`sudo -n mkdir -p ${DESKTOP_DIR}`);
  await writeGuestFile("/usr/local/bin/webos-desktop-setup", SETUP_SH, "755");
  await writeGuestFile("/usr/local/bin/webos-desktop-start", START_SH, "755");
  await writeGuestFile(`${DESKTOP_DIR}/session.sh`, SESSION_SH, "755");
  await writeGuestFile(`${DESKTOP_DIR}/settings.sh`, SETTINGS_SH, "755");
  await writeGuestFile(`${DESKTOP_DIR}/xorg.conf.webos`, XORG_CONF, "644");
  await writeGuestFile(`${DESKTOP_DIR}/make-wallpaper.py`, WALLPAPER_PY, "755");
  // The setup script reads the eatmydata flag, so sync it before
  // runDesktop() decides whether to launch setup.
  await syncEatmydataFlag();
}

const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runDesktop(): Promise<void> {
  if (desktopRunning || !vm) return;
  desktopRunning = true;
  const alive = () => vm !== null && booted;
  try {
    post("status", {
      stage: "desktop-starting",
      text: "デスクトップを準備しています…",
    });
    await writeDesktopScripts();
    const marker = await guestExec(
      `test -f ${DESKTOP_DIR}/installed && echo YES || echo NO`,
    );
    // Keep the boot path's setup-pending flag in sync with the
    // guest's real state (see SETUP_DONE_KEY): the marker is the
    // truth, the flag is only the pre-boot hint derived from it.
    setSetupDoneFlag(marker.out.includes("YES"));
    if (!marker.out.includes("YES")) {
      post("status", {
        stage: "desktop-setup",
        text: "デスクトップの初回セットアップ中です。パッケージ（約570個・数百MB）をダウンロードして入れるため、しばらくかかります。ターミナルはそのまま使えます。",
      });
      // Stream the setup log to the app while the (long) first-time
      // setup runs, so the user watches the real apt / dpkg output
      // instead of a bare progress line. The guest setup writes
      // /home/user/webos-desktop-setup.log; each poll below fetches
      // only the bytes appended since the previous poll and forwards
      // them as "setup-log" status chunks. The reset note posted
      // here makes the app clear any buffer from an earlier run.
      post("status", { stage: "setup-log", text: "", note: "reset" });
      await guestExec(
        "sudo -n sh -c 'nohup /usr/local/bin/webos-desktop-setup > /home/user/webos-desktop-setup.log 2>&1 &'",
      );
      let logOffset = 0;
      let done = false;
      // The watch runs up to ~3 hours (3600 polls x 3 s): a setup
      // that hits a network outage now retries inside the guest
      // for a long window, and the earlier ~60-minute cap could
      // declare failure while a healthy retry was still making
      // progress. The loop still exits the moment the guest marks
      // itself installed or the setup process disappears.
      for (let i = 0; i < 3600 && alive(); i++) {
        await sleepMs(3000);
        // The chunk travels as base64: a raw `head -c 6000` cut can
        // split a UTF-8 sequence at the boundary, and the exec
        // channel's text decode would turn both halves into U+FFFD
        // (mojibake in the setup log, review 2026-12-13). Base64 is
        // ASCII-safe through the decode, and the byte-exact prefix
        // below stops at a character boundary.
        const chunkRes = await guestExec(
          "F=/home/user/webos-desktop-setup.log; S=$(stat -c %s \"$F\" 2>/dev/null || echo 0); " +
            `echo "SIZE $S"; tail -c +${logOffset + 1} "$F" 2>/dev/null | head -c 6000 | base64 -w0`,
          30_000,
        ).catch(() => ({ out: "", code: null }));
        const nl = chunkRes.out.indexOf("\n");
        if (nl >= 0) {
          const sizeMatch = /^SIZE (\d+)$/.exec(chunkRes.out.slice(0, nl).trim());
          if (sizeMatch) {
            const size = Number(sizeMatch[1]);
            if (size < logOffset) {
              // The log file was recreated (setup relaunched):
              // restart the stream and have the app clear its
              // buffer, so old and new runs never mix.
              logOffset = 0;
              post("status", { stage: "setup-log", text: "", note: "reset" });
            } else if (size > logOffset) {
              const b64 = chunkRes.out.slice(nl + 1).replace(/\s+/g, "");
              let bytes: Uint8Array | null = null;
              try {
                const bin = atob(b64);
                bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              } catch {
                bytes = null;
              }
              if (bytes && bytes.length > 0) {
                // Longest prefix that ends on a UTF-8 boundary: if
                // the tail of the buffer is an incomplete sequence,
                // leave those bytes for the next poll (the offset
                // only advances past what was actually decoded).
                let end = bytes.length;
                let i = end - 1;
                while (i >= 0 && end - i <= 4 && (bytes[i] & 0xc0) === 0x80) i--;
                if (i >= 0 && end - i <= 4) {
                  const lead = bytes[i];
                  const need = lead < 0x80 ? 1 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
                  if (end - i < need) end = i;
                }
                if (end > 0) {
                  logOffset += end;
                  const chunk = new TextDecoder().decode(bytes.subarray(0, end));
                  if (chunk) post("status", { stage: "setup-log", text: chunk });
                }
              }
            }
          }
        }
        const tail = await guestExec(
          "tail -c 300 /home/user/webos-desktop-setup.log 2>/dev/null; test -f " +
            DESKTOP_DIR +
            "/installed && echo __INSTALLED__; pgrep -f webos-desktop-setup >/dev/null && echo __RUNNING__ || echo __GONE__",
          30_000,
        ).catch(() => ({ out: "", code: null }));
        if (tail.out.includes("__INSTALLED__")) {
          setSetupDoneFlag(true);
          done = true;
          break;
        }
        if (tail.out.includes("__GONE__") && i > 2) {
          post("status", {
            stage: "desktop-error",
            text: "デスクトップのセットアップに失敗しました。ネットワーク接続を確認して、再起動してもう一度試してください。ターミナルは使えます。",
          });
          return;
        }
        const lastLine =
          tail.out
            .split("\n")
            .map((s) => s.trim())
            .filter((s) => s.length > 0)
            .pop() ?? "";
        if (lastLine) {
          post("status", {
            stage: "desktop-setup",
            text: `デスクトップの初回セットアップ中です…\n${lastLine.slice(0, 160)}`,
          });
        }
      }
      if (!done) {
        post("status", {
          stage: "desktop-error",
          text: "デスクトップのセットアップが時間内に終わりませんでした。再起動すると続きから再開します。ターミナルは使えます。",
        });
        return;
      }
    }

    post("status", {
      stage: "desktop-starting",
      text: "デスクトップを起動しています…（初回は数分かかることがあります）",
    });
    // The start script stays alive as the session anchor, so it is
    // launched detached; readiness is polled via the shell process.
    await guestExec(
      "sudo -n sh -c 'nohup /usr/local/bin/webos-desktop-start > /home/user/webos-desktop-start.out 2>&1 &'",
      60_000,
    );
    let shellUp = false;
    for (let i = 0; i < 48 && alive(); i++) {
      await sleepMs(5000);
      const ps = await guestExec(
        "pgrep -u user gnome-shell >/dev/null && echo UP || echo DOWN",
        30_000,
      ).catch(() => ({ out: "DOWN", code: null }));
      if (ps.out.includes("UP")) {
        shellUp = true;
        break;
      }
      const xlog = await guestExec("tail -1 /home/user/webos-desktop.log 2>/dev/null", 30_000).catch(
        () => ({ out: "", code: null }),
      );
      if (xlog.out.includes("XORG_FAILED")) {
        post("status", {
          stage: "desktop-error",
          text: "画面サーバー（Xorg）を起動できませんでした。ターミナルは使えます。",
        });
        return;
      }
    }
    if (!alive()) return;
    if (shellUp) {
      // The shell process existing is not the desktop being visible:
      // the stage paints up to a few minutes later on a slow device.
      // Wait for the first non-black frame before switching views so
      // the user is not left staring at a black canvas.
      for (let i = 0; i < 36 && alive(); i++) {
        try {
          const f = vm?.frame();
          if (f) {
            let lit = false;
            for (let p = 0; p < f.data.length; p += 4096) {
              if (f.data[p] > 12 || f.data[p + 1] > 12 || f.data[p + 2] > 12) {
                lit = true;
                break;
              }
            }
            if (lit) break;
          }
        } catch {
          /* frame not open yet */
        }
        await sleepMs(5000);
      }
      if (!alive()) return;
      post("status", { stage: "desktop-ready", text: "デスクトップが起動しました" });
      setView("desktop");
    } else {
      const tail = await guestExec("tail -c 400 /home/user/webos-session.log 2>/dev/null", 30_000).catch(
        () => ({ out: "", code: null }),
      );
      post("status", {
        stage: "desktop-error",
        text: `デスクトップ画面を起動できませんでした。ターミナルは使えます。\n${tail.out.slice(-200)}`,
      });
    }
  } catch (err) {
    if (alive()) {
      post("status", {
        stage: "desktop-error",
        text: `デスクトップの起動に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  } finally {
    desktopRunning = false;
  }
}

/* ---------------- Wave 3: keybar input, disk backup, file drop ----------------
 *
 * All of these ride the SAME nonce-checked parent channel as init /
 * set-view (see the handler at the bottom) and reuse the existing
 * guest channels — the login pty (pty.write), vm.evdev for the
 * desktop, guestExec() (vm.exec) for commands, and the SDK's own
 * data-disk export / import for the backup. No new transport.
 */

/** Max size of one dropped / uploaded file (host-side hard cap). */
const UPLOAD_MAX_BYTES = 32 * 1024 * 1024;
/** Max size of a disk backup file accepted for restore. */
const IMPORT_MAX_BYTES = 512 * 1024 * 1024;

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

interface KeyInput {
  code: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
}

/** xterm-style escape sequence for one key press (terminal view). */
function terminalSequence(k: KeyInput): string | null {
  // xterm modifier parameter: 1 + shift(1) + alt(2) + ctrl(4).
  const param = 1 + (k.shift ? 1 : 0) + (k.alt ? 2 : 0) + (k.ctrl ? 4 : 0);
  const csi = (final: string, tilde?: number): string =>
    tilde !== undefined
      ? param === 1
        ? `\x1b[${tilde}~`
        : `\x1b[${tilde};${param}~`
      : param === 1
        ? `\x1b[${final}`
        : `\x1b[1;${param}${final}`;
  switch (k.code) {
    case "Escape":
      return "\x1b";
    case "Tab":
      return k.shift ? "\x1b[Z" : "\t";
    case "Enter":
    case "NumpadEnter":
      return "\r";
    case "Backspace":
      return "\x7f";
    case "Space":
      return k.ctrl ? "\x00" : " ";
    case "ArrowUp":
      return csi("A");
    case "ArrowDown":
      return csi("B");
    case "ArrowRight":
      return csi("C");
    case "ArrowLeft":
      return csi("D");
    case "Home":
      return csi("H");
    case "End":
      return csi("F");
    case "PageUp":
      return csi("", 5);
    case "PageDown":
      return csi("", 6);
    case "Delete":
      return csi("", 3);
    case "Insert":
      return csi("", 2);
    default:
      break;
  }
  if (/^Key[A-Z]$/.test(k.code)) {
    const letter = k.code.slice(3);
    if (k.ctrl) return String.fromCharCode(letter.charCodeAt(0) - 64);
    const ch = k.shift ? letter : letter.toLowerCase();
    return k.alt ? `\x1b${ch}` : ch;
  }
  if (/^Digit[0-9]$/.test(k.code)) {
    const ch = k.code.slice(5);
    return k.alt ? `\x1b${ch}` : ch;
  }
  return null;
}

/** One key press on the guest desktop (evdev, modifiers held). */
function evdevKey(k: KeyInput): void {
  if (!vm?.evdev) return;
  const main = domCodeToLinux(k.code);
  if (main === undefined) return;
  const mods: number[] = [];
  const push = (code: string) => {
    const c = domCodeToLinux(code);
    if (c !== undefined) mods.push(c);
  };
  if (k.ctrl) push("ControlLeft");
  if (k.alt) push("AltLeft");
  if (k.shift) push("ShiftLeft");
  for (const c of mods) vm.evdev.key(c, true);
  vm.evdev.key(main, true);
  vm.evdev.key(main, false);
  for (const c of [...mods].reverse()) vm.evdev.key(c, false);
}

/** US-layout character map for typing text on the desktop. */
function charKey(ch: string): KeyInput | null {
  if (ch === "\n" || ch === "\r") return { code: "Enter" };
  if (ch === "\t") return { code: "Tab" };
  if (ch === " ") return { code: "Space" };
  if (/[a-z]/.test(ch)) return { code: `Key${ch.toUpperCase()}` };
  if (/[A-Z]/.test(ch)) return { code: `Key${ch}`, shift: true };
  if (/[0-9]/.test(ch)) return { code: `Digit${ch}` };
  const symbols: Record<string, { code: string; shift?: boolean }> = {
    "-": { code: "Minus" }, _: { code: "Minus", shift: true },
    "=": { code: "Equal" }, "+": { code: "Equal", shift: true },
    "[": { code: "BracketLeft" }, "{": { code: "BracketLeft", shift: true },
    "]": { code: "BracketRight" }, "}": { code: "BracketRight", shift: true },
    "\\": { code: "Backslash" }, "|": { code: "Backslash", shift: true },
    ";": { code: "Semicolon" }, ":": { code: "Semicolon", shift: true },
    "'": { code: "Quote" }, '"': { code: "Quote", shift: true },
    "`": { code: "Backquote" }, "~": { code: "Backquote", shift: true },
    ",": { code: "Comma" }, "<": { code: "Comma", shift: true },
    ".": { code: "Period" }, ">": { code: "Period", shift: true },
    "/": { code: "Slash" }, "?": { code: "Slash", shift: true },
    "!": { code: "Digit1", shift: true }, "@": { code: "Digit2", shift: true },
    "#": { code: "Digit3", shift: true }, $: { code: "Digit4", shift: true },
    "%": { code: "Digit5", shift: true }, "^": { code: "Digit6", shift: true },
    "&": { code: "Digit7", shift: true }, "*": { code: "Digit8", shift: true },
    "(": { code: "Digit9", shift: true }, ")": { code: "Digit0", shift: true },
  };
  return symbols[ch] ?? null;
}

function sendKeyToGuest(k: KeyInput): void {
  if (!vm) return;
  if (view === "desktop" && desktopEnabled) {
    evdevKey(k);
    return;
  }
  const seq = terminalSequence(k);
  if (seq !== null && pty) void pty.write(seq).catch(() => undefined);
}

function sendTextToGuest(text: string): void {
  if (!vm || !text) return;
  // Cap one paste so a huge clipboard cannot flood the guest.
  const clipped = text.slice(0, 64 * 1024);
  if (view === "desktop" && desktopEnabled) {
    for (const ch of clipped) {
      const k = charKey(ch);
      if (k) evdevKey(k);
    }
    return;
  }
  if (pty) void pty.write(clipped).catch(() => undefined);
}

/**
 * Backup: the data disk's current content as a gzipped kwsparse
 * image (the SDK's native format — CowDisk.exportParts() on the
 * inline path, KernelHandle.exportDisk(0) on the worker path; the
 * data disk is disks[0] in both). Downloaded by THIS page, so no
 * bytes cross the parent channel. Restore is importDiskBackup().
 */
async function exportDiskBackup(): Promise<void> {
  if (!vm || !booted) {
    post("status", { stage: "disk-error", text: "Linux が起動していないため、バックアップできません" });
    return;
  }
  post("status", { stage: "disk-exporting", text: "保存用ディスクを書き出しています…" });
  try {
    try {
      await vm.sync({ timeout: 15_000 });
    } catch {
      /* sync is best-effort; the export reads the store either way */
    }
    let parts: BlobPart[];
    if (dataDisk) {
      parts = (await dataDisk.exportParts()).parts;
    } else {
      const h = vm as unknown as {
        exportDisk?: (index: number) => Promise<{ parts: BlobPart[] }>;
      };
      if (typeof h.exportDisk !== "function") {
        throw new Error("この起動方式ではディスクを書き出せません");
      }
      parts = (await h.exportDisk(0)).parts;
    }
    const blob = await gzipBlob(parts);
    downloadBlob(blob, "webos-linux-disk.kwsparse.gz");
    post("status", {
      stage: "disk-exported",
      text: `保存用ディスクのバックアップをダウンロードしました（${(blob.size / 1048576).toFixed(1)} MB）`,
    });
  } catch (err) {
    post("status", {
      stage: "disk-error",
      text: `バックアップに失敗しました: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

/**
 * Restore: replace the persisted data disk with a backup made by
 * exportDiskBackup(), via the SDK's importDataDisk() (the same
 * name / version / backend identity as openDataDisk / resetDataDisk
 * — gzipped or plain kwsparse are both accepted). The disk must
 * not be attached, so the VM is stopped first; the shell reboots
 * afterwards. Bytes arrive from the shell (its file picker has the
 * real user gesture) over the parent channel.
 */
async function importDiskBackup(dataRaw: unknown): Promise<void> {
  const bytes =
    dataRaw instanceof ArrayBuffer
      ? new Uint8Array(dataRaw)
      : dataRaw instanceof Uint8Array
        ? dataRaw
        : null;
  if (!bytes || bytes.byteLength === 0) {
    post("status", { stage: "disk-error", text: "復元するファイルが空です" });
    return;
  }
  if (bytes.byteLength > IMPORT_MAX_BYTES) {
    post("status", { stage: "disk-error", text: "バックアップファイルが大きすぎます（上限 512 MB）" });
    return;
  }
  post("status", { stage: "disk-importing", text: "保存用ディスクを復元しています…" });
  await stopVm();
  // The imported disk's desktop-setup state is unknown; the safe
  // direction is "pending" (inline boot), as after a reset.
  setSetupDoneFlag(false);
  dataDisk = null;
  try {
    const r = await importDataDisk(bytes, {
      name: DATA_DISK_NAME,
      version: DATA_DISK_VERSION,
      backend: "idb",
    });
    post("status", {
      stage: "disk-imported",
      text: `保存用ディスクを復元しました（${r.blocks} ブロック）。Linux を起動すると復元した内容で立ち上がります`,
    });
  } catch (err) {
    post("status", {
      stage: "disk-error",
      text: `復元に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

/** Package list via the guest's own package manager (guestExec). */
async function exportPackages(): Promise<void> {
  if (!vm || !booted) {
    post("status", { stage: "disk-error", text: "Linux が起動していないため、パッケージ一覧を取得できません" });
    return;
  }
  try {
    const cmd =
      currentDistro === "alpine"
        ? "apk list --installed 2>/dev/null || apk info -v"
        : "dpkg -l";
    const r = await guestExec(cmd, 60_000);
    if (!r.out) throw new Error("ゲストから一覧を取得できませんでした");
    downloadBlob(
      new Blob([`${r.out}\n`], { type: "text/plain;charset=utf-8" }),
      "webos-linux-packages.txt",
    );
    post("status", { stage: "packages-exported", text: "インストール済みパッケージ一覧をダウンロードしました" });
  } catch (err) {
    post("status", {
      stage: "disk-error",
      text: `パッケージ一覧の取得に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

/**
 * Sanitize a dropped file's name for the guest: basename only, no
 * path separators / shell metacharacters / control characters, no
 * leading dots, length-capped. The name is only ever used inside
 * single quotes in the upload command, and "'" is replaced too.
 */
function sanitizeUploadName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|']/g, "_")
    .replace(/^\.+/, "")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 128);
}

/**
 * One host file dropped on the Linux window: stream its raw bytes
 * through a guest subprocess's stdin into ~/Downloads (binary-safe,
 * no base64 round-trip through shell command arguments).
 */
async function receiveUpload(nameRaw: unknown, dataRaw: unknown): Promise<void> {
  const name = sanitizeUploadName(nameRaw);
  const bytes =
    dataRaw instanceof ArrayBuffer
      ? new Uint8Array(dataRaw)
      : dataRaw instanceof Uint8Array
        ? dataRaw
        : null;
  if (!vm || !booted) {
    post("status", { stage: "upload-error", text: "Linux が起動していないため、ファイルを送れません" });
    return;
  }
  if (!name || !bytes) {
    post("status", { stage: "upload-error", text: "ファイル名またはデータが不正です" });
    return;
  }
  if (bytes.byteLength > UPLOAD_MAX_BYTES) {
    post("status", {
      stage: "upload-error",
      text: `「${name}」が大きすぎます（1ファイル上限 32 MB）`,
    });
    return;
  }
  try {
    await guestExec("mkdir -p /home/user/Downloads");
    const sub = await vm.spawn("sh", ["-c", `cat > '/home/user/Downloads/${name}'`], {
      pty: false,
    });
    // Drain (discard) both output pipes so the session cannot stall.
    void sub.stdout.cancel().catch(() => undefined);
    void sub.stderr.cancel().catch(() => undefined);
    const writer = sub.stdin.getWriter();
    const CHUNK = 64 * 1024;
    for (let off = 0; off < bytes.byteLength; off += CHUNK) {
      await writer.write(bytes.subarray(off, off + CHUNK));
    }
    await writer.close();
    const end = await sub.ended;
    if (end.type !== "exit" || end.code !== 0) {
      throw new Error("ゲスト側の書き込みが正常に終わりませんでした");
    }
    post("status", {
      stage: "upload-done",
      text: `「${name}」をゲストの /home/user/Downloads に転送しました`,
    });
  } catch (err) {
    post("status", {
      stage: "upload-error",
      text: `転送に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

/* ---------------- parent protocol ---------------- */

window.addEventListener("message", (event) => {
  if (!PARENT_ORIGINS.has(event.origin)) return;
  const data = event.data as Record<string, unknown> | null;
  if (!data || data.ns !== "webos-linux" || data.nonce !== nonce) return;

  if (data.type === "init") {
    parentOrigin = event.origin;
    const cfg: InitConfig = {
      distro: typeof data.distro === "string" ? data.distro : "debian",
      memoryMiB: typeof data.memoryMiB === "number" ? data.memoryMiB : 1024,
      cpus:
        typeof data.cpus === "number"
          ? Math.min(16, Math.max(1, Math.floor(data.cpus)))
          : 1,
      network: data.network !== false,
      endpoints: Array.isArray(data.endpoints)
        ? data.endpoints.filter((u): u is string => typeof u === "string")
        : [],
      imgBase:
        typeof data.imgBase === "string" && data.imgBase.startsWith("https://")
          ? data.imgBase
          : null,
      rxToken:
        typeof data.rxToken === "string" && data.rxToken.length >= 32
          ? data.rxToken
          : null,
      desktop: data.desktop === true,
      eatmydata: data.eatmydata === true,
      resolution:
        data.resolution !== null &&
        typeof data.resolution === "object" &&
        typeof (data.resolution as Record<string, unknown>).width === "number" &&
        typeof (data.resolution as Record<string, unknown>).height === "number"
          ? {
              width: (data.resolution as Record<string, unknown>).width as number,
              height: (data.resolution as Record<string, unknown>).height as number,
            }
          : null,
    };
    // Mirror the entitlement into THIS origin's storage under the
    // same RAW key before boot mints this origin's gate session, so
    // lib/proxyGate's issuance presents it and the bridges / Wisp
    // workers can enforce host policy on the claim (2026-12-07).
    try {
      if (cfg.rxToken) localStorage.setItem("webos.sys.rx.v1", cfg.rxToken);
      else localStorage.removeItem("webos.sys.rx.v1");
    } catch {
      /* storage unavailable — issuance simply presents nothing */
    }
    post("status", { stage: "ready", text: "" });
    void boot(cfg);
  } else if (data.type === "set-view") {
    parentOrigin = event.origin;
    setView(data.view === "desktop" ? "desktop" : data.view === "apps" ? "apps" : "terminal");
  } else if (data.type === "run-app") {
    parentOrigin = event.origin;
    if (typeof data.app === "string" && data.app.length <= 32) void runWlandApp(data.app);
  } else if (data.type === "reset-disk") {
    parentOrigin = event.origin;
    void resetDisk();
  } else if (data.type === "key") {
    parentOrigin = event.origin;
    const k = data.key as Record<string, unknown> | null;
    if (k && typeof k.code === "string" && k.code.length <= 32) {
      sendKeyToGuest({ code: k.code, ctrl: k.ctrl === true, alt: k.alt === true, shift: k.shift === true });
    }
  } else if (data.type === "text") {
    parentOrigin = event.origin;
    if (typeof data.text === "string") sendTextToGuest(data.text);
  } else if (data.type === "set-resolution") {
    parentOrigin = event.origin;
    if (typeof data.width === "number" && typeof data.height === "number") {
      setResolution(data.width, data.height);
    }
  } else if (data.type === "export-disk") {
    parentOrigin = event.origin;
    void exportDiskBackup();
  } else if (data.type === "import-disk") {
    parentOrigin = event.origin;
    void importDiskBackup(data.data);
  } else if (data.type === "export-packages") {
    parentOrigin = event.origin;
    void exportPackages();
  } else if (data.type === "upload-file") {
    parentOrigin = event.origin;
    void receiveUpload(data.name, data.data);
  } else if (data.type === "stop") {
    stopping = stopVm();
  }
});

window.addEventListener("pagehide", () => {
  void stopVm();
});

// Opened directly (not embedded): explain instead of hanging.
window.setTimeout(() => {
  if (!parentOrigin && window.parent === window) {
    showOverlay(
      "Web OS の Linux アプリから開いてください",
      "このページは Web OS の Linux アプリ専用のホストです。単体では起動しません。",
    );
  }
}, 4000);
