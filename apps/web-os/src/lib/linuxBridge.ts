/**
 * Shell side of the Linux host channel (unkernel, 2026-12-04).
 *
 * The Linux app does not run an emulator in the shell origin: it
 * embeds the linux host page (linux-host.html) served by the proxy
 * origin — the same origin-isolation pattern as the browser proxy
 * (lib/proxyBridge.ts). The host page runs the unkernel Wasm Linux
 * kernel inline, owns the distro images, the persistent disk and
 * the Wisp backend, and renders the terminal itself; the shell only
 * sends settings at init and shows boot status.
 *
 * Trust rules mirror proxyBridge: the parent generates a per-mount
 * nonce, passes it in the iframe URL hash (#webosLinux=<nonce>),
 * and accepts a message only when its origin is exactly
 * PROXY_ORIGIN, its source is the exact iframe window, and it
 * carries ns "webos-linux" plus the nonce. Commands are posted with
 * targetOrigin PROXY_ORIGIN.
 */
import { PROXY_ORIGIN } from "./proxyBridge";

// Extensionless: Pages 308-redirects /linux-host.html to
// /linux-host; going straight to the canonical URL keeps the
// nonce fragment out of redirect handling entirely.
export const LINUX_HOST_URL = `${PROXY_ORIGIN}/linux-host`;

export interface LinuxHostStatus {
  stage: string;
  text: string;
  note?: string | null;
  /** Current host view, sent with stage "view". */
  view?: string;
}

export interface LinuxInit {
  distro: string;
  memoryMiB: number;
  /**
   * Guest CPU cores (SMP). 1 (or absent) = the classic inline boot;
   * 2+ = the host boots the kernel in a worker on that many CPUs and
   * falls back to the inline boot when the environment cannot.
   */
  cpus?: number;
  network: boolean;
  endpoints: string[];
  /**
   * Base URL of the distro image Worker used by the multicore
   * (SMP) boot, supplied by the shell from its gate session
   * (2026-12-08: delivered inside the gated endpoint map so the
   * address ships in no bundle). Null/absent → the host skips the
   * SMP boot and uses the inline boot, whose images are the
   * same-origin split parts.
   */
  imgBase?: string | null;
  /**
   * Device-held entitlement token (lib/rx), mirrored by the host
   * into its own storage so the host's gate issuance presents it
   * (route-level host policy, 2026-12-07). Null when none is held.
   */
  rxToken?: string | null;
  /**
   * Desktop framebuffer size (Wave 3): the host's deskSize() uses
   * it from the first frame, so a fresh desktop boot really runs
   * at this resolution (it is not a display scale). Changing it
   * mid-session goes through postSetResolution instead.
   */
  resolution?: { width: number; height: number };
  /** Ubuntu-style GNOME desktop (Debian guest only). */
  desktop?: boolean;
  /**
   * Route the Debian guest's package operations (the desktop's
   * first-time setup and interactive apt / apt-get / dpkg) through
   * eatmydata, disabling fsync waits (Debian only, opt-in).
   */
  eatmydata?: boolean;
}

/**
 * Queued host→guest file uploads from OTHER apps (Wave 9,
 * lib/localFs sends mounted-folder files here). The bridge
 * channel is per-mount and owned by the Linux app, so uploads
 * are stashed in this module and announced with a window event;
 * the Linux app flushes the queue through its live channel when
 * the event arrives, and again when the guest reports "booted".
 * One-way only (into ~/Downloads), exactly like the Linux app's
 * own drag & drop — there is no shared directory to bridge.
 */
export const LINUX_UPLOAD_EVENT = "webos:linux-upload";

export interface PendingLinuxUpload {
  name: string;
  data: ArrayBuffer;
}

const pendingLinuxUploads: PendingLinuxUpload[] = [];

export function queueLinuxUpload(name: string, data: ArrayBuffer): void {
  pendingLinuxUploads.push({ name, data });
  try {
    window.dispatchEvent(new CustomEvent(LINUX_UPLOAD_EVENT));
  } catch {
    /* no window (tests): the stash alone still works */
  }
}

/** Drain the queued uploads (the Linux app calls this when its
 *  channel can accept them). */
export function takeLinuxUploads(): PendingLinuxUpload[] {
  return pendingLinuxUploads.splice(0, pendingLinuxUploads.length);
}

export function makeLinuxNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * One keybar / programmatic key press (Wave 3). `code` is a DOM
 * KeyboardEvent.code ("Escape", "Tab", "ArrowUp", "KeyC", …); the
 * host turns it into a pty escape sequence in terminal view or an
 * evdev key (via the SDK's domCodeToLinux) in desktop view, with
 * the modifiers held around it.
 */
export interface LinuxKeyInput {
  code: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
}

export interface LinuxChannel {
  postInit(init: LinuxInit): void;
  postResetDisk(): void;
  postStop(): void;
  postSetView(view: "terminal" | "desktop" | "apps"): void;
  /**
   * Launch one catalogued GUI app as a wland window (Wave 2.5).
   * The id is one of the host's fixed catalog keys (foot, chromium,
   * firefox, nautilus, gimp, texteditor) — never a free-form
   * command; the host validates, installs on demand and launches.
   */
  postRunApp(app: string): void;
  /** Send one special / modified key to the guest (Wave 3 keybar). */
  postKey(key: LinuxKeyInput): void;
  /** Send literal text to the guest (keybar paste). */
  postText(text: string): void;
  /** Change the desktop framebuffer size (Wave 3 presets). */
  postSetResolution(width: number, height: number): void;
  /** Ask the host to download a backup of the data disk. */
  postExportDisk(): void;
  /** Replace the data disk with a backup file's bytes (transferred). */
  postImportDisk(data: ArrayBuffer): void;
  /** Ask the host to download the guest's package list. */
  postExportPackages(): void;
  /** Upload one host file into the guest's ~/Downloads (transferred). */
  postUploadFile(name: string, data: ArrayBuffer): void;
  detach(): void;
}

export function attachLinuxChannel(
  iframe: HTMLIFrameElement,
  nonce: string,
  onStatus: (status: LinuxHostStatus) => void,
): LinuxChannel {
  const post = (msg: Record<string, unknown>, transfer?: Transferable[]) => {
    if (transfer && transfer.length > 0) {
      iframe.contentWindow?.postMessage({ ns: "webos-linux", nonce, ...msg }, PROXY_ORIGIN, transfer);
    } else {
      iframe.contentWindow?.postMessage({ ns: "webos-linux", nonce, ...msg }, PROXY_ORIGIN);
    }
  };
  const listener = (event: MessageEvent) => {
    if (event.origin !== PROXY_ORIGIN) return;
    if (event.source !== iframe.contentWindow) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || data.ns !== "webos-linux" || data.nonce !== nonce) return;
    if (data.type === "status" && typeof data.stage === "string") {
      onStatus({
        stage: data.stage,
        text: typeof data.text === "string" ? data.text : "",
        note: typeof data.note === "string" ? data.note : null,
        view: typeof data.view === "string" ? data.view : undefined,
      });
    }
  };
  window.addEventListener("message", listener);
  return {
    postInit: (init) => post({ type: "init", ...init }),
    postResetDisk: () => post({ type: "reset-disk" }),
    postStop: () => post({ type: "stop" }),
    postSetView: (view) => post({ type: "set-view", view }),
    postRunApp: (app) => post({ type: "run-app", app }),
    postKey: (key) => post({ type: "key", key }),
    postText: (text) => post({ type: "text", text }),
    postSetResolution: (width, height) => post({ type: "set-resolution", width, height }),
    postExportDisk: () => post({ type: "export-disk" }),
    postImportDisk: (data) => post({ type: "import-disk", data }, [data]),
    postExportPackages: () => post({ type: "export-packages" }),
    postUploadFile: (name, data) => post({ type: "upload-file", name, data }, [data]),
    detach: () => window.removeEventListener("message", listener),
  };
}
