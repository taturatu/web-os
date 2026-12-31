import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
} from "react";
import {
  attachHostChannel,
  BROWSE_URL,
  BROWSE_URLS,
  getHostWispEndpoints,
  orderedProxyOrigins,
  postToHost,
  PROXY_ORIGIN,
  RELAY_URL,
  RELAY_URLS,
  rememberProxyOrigin,
  type HostMessage,
} from "../lib/proxyBridge";
import { t } from "../lib/i18n";
import {
  getPathMode,
  getTransportEngine,
  hasManualEngineChoice,
  type PathMode,
  type TransportEngine,
} from "../lib/proxy";
import { IS_INSTABOX_FLAVOR } from "../lib/flavor";
import { ensureGate } from "../lib/proxyGate";
import { trackProxyHostResult, trackProxyLeg } from "../lib/activityAnalytics";

/**
 * ProxyFrame — the shell-side half of the origin-isolated proxy
 * (2026-11-27). Renders an iframe pointing at a proxy host page
 * (orderedProxyOrigins() candidates, tried in order until one
 * reaches "ready"; the winner is remembered on-device) and speaks
 * the postMessage protocol in lib/proxyBridge.ts. Everything the apps used to do by
 * reaching into a same-origin iframe (URL/title sync, UV error
 * detection, download hooks, find/reader/screenshot, engine control)
 * is now a command to, or an event from, the host page — the shell
 * never touches the proxied document, and the proxied document can
 * never touch the shell.
 *
 * The frame remounts (React key) only on hard resets (Retry / host
 * reload); the Browser's frame is persistent across tab switches
 * (perf-client1, 2026-12-30) and is navigated through initialUrl.
 * In-page navigations arrive as onNav events; the initial URL is
 * handed to the host at init and later changes of the `initialUrl`
 * prop are sent as navigate commands (an empty initialUrl — start
 * page or a gated URL — sends nothing: the frame just keeps showing
 * whatever it had, hidden behind the start page).
 */

export type ProxyBridgeMode = "browser" | "service" | "scratch" | "ocha";
export type ProxyPhase = "starting" | "ready" | "error";

export interface ProxyProbe {
  href: string;
  realUrl: string | null;
  readyState: string;
  title: string;
  textLen: number;
  hasErrorTrace: boolean;
  isUvError: boolean;
  portDeath: boolean;
  /** Increments with every new inner document on the host. */
  navEpoch: number;
  selectors: Record<string, boolean>;
  texts: Record<string, boolean>;
}

export interface ProxyNav {
  realUrl: string;
  title: string;
  textLen: number;
  /** True when this load was commanded by the shell (navigate / tab
   *  switch / reload) rather than an in-page navigation. */
  commanded: boolean;
}

export interface ProxyEndpointInfo {
  id: string;
  label: string;
  url: string;
}

export interface ProxyFrameHandle {
  navigate: (url: string) => void;
  reloadFrame: () => void;
  /** Resolves when the host reports the engine state after applying. */
  setEngine: (engine: TransportEngine) => Promise<void>;
  /** Resolves when the host reports state after re-applying the
   *  transport with the new path mode (2026-12-08). */
  setPathMode: (mode: PathMode) => Promise<void>;
  /** Resolves when the host reports the engine state after the
   *  refresh (re-probe + re-apply) completes. */
  refreshTransport: () => Promise<void>;
  resetHost: () => void;
  find: (query: string, backwards: boolean) => Promise<boolean>;
  reader: () => Promise<{ title: string; text: string } | null>;
  screenshot: () => Promise<Blob | null>;
  /** Resolves once the host reports phase "ready". */
  ready: () => Promise<void>;
}

export interface ProxyFrameProps {
  initialUrl: string;
  bridge: ProxyBridgeMode;
  /** Engine the host should start on (the app's remembered engine
   *  or the current applied one). Defaults to the shell's current
   *  applied engine. */
  initialEngine?: TransportEngine;
  /** Per-app transport path override (2026-12-11): a service
   *  whose start page pulls hundreds of small files (the uwaki
   *  game preloads ~390 voice clips) is latency-bound on the
   *  Wisp legs and rides the relay leg first instead. Defaults
   *  to the shell's current path mode. On flavors where the
   *  relay is pinned off the host collapses to the legacy legs
   *  regardless, so the override is inert there. */
  pathMode?: PathMode;
  probeSelectors?: string[];
  probeTexts?: string[];
  probeIntervalMs?: number;
  /** perf-client5 (2026-12-30): only run the body-text probe (bot-wall
   *  phrases) on search-engine hosts — normal pages get the lightweight
   *  title / #errorTrace / readyState probe. Unset = body text on every
   *  host (apps that pass their own boot texts). */
  probeTextOnSearchOnly?: boolean;
  autoHeal?: boolean;
  allow?: string;
  title: string;
  className?: string;
  style?: CSSProperties;
  onState?: (phase: ProxyPhase, error?: string) => void;
  onNav?: (nav: ProxyNav) => void;
  /** A proxied page asked to open a link outside the frame
   *  (target=_blank/_top/_parent or window.open — intercepted by
   *  the host and decoded back to the real URL). When unset, the
   *  frame navigates ITSELF to the URL in place: before the
   *  interception existed, these actions ejected the user onto
   *  the proxy origin's guidance page (see proxy-host/main.ts,
   *  escape-navigation interception). */
  onOpenTab?: (url: string) => void;
  onProbe?: (probe: ProxyProbe) => void;
  onDownloadLink?: (url: string, cookie?: string) => void;
  onDownloadBlob?: (name: string, blob: Blob) => void;
  onSaveBlob?: (name: string, blob: Blob, bytes?: Uint8Array) => void;
  onEngine?: (engine: TransportEngine, endpoint: ProxyEndpointInfo) => void;
}

interface PendingCall {
  resolve: (value: never) => void;
  timer: number;
}

/* Candidate watchdog (2026-12-31 fallback wiring): a candidate that
 * does not even answer host-ready within ~9 s is treated as blocked
 * (domain filtered / framing refused) and the next candidate is
 * tried automatically. Once a host HAS answered, its boot tail
 * (service-worker activation, endpoint probes, transport apply —
 * prestage overlaps most of it, but a cold origin can still take
 * well over 9 s) gets a longer grace before the candidate is given
 * up on, so a slow-but-healthy host is not churned through the
 * whole chain. A host-reported init error keeps the pre-existing
 * behaviour first: one silent reload of the SAME candidate, and
 * only a second error advances to the next candidate. */
const HOST_ANSWER_TIMEOUT_MS = 9000;
const HOST_READY_GRACE_MS = 21000;

/* The device-held entitlement token (lib/rx stores it under this
 * RAW key) is mirrored to the proxy host so the host's own gate
 * issuance can present it and the bridges / Wisp workers can act
 * on the claim server-side (route-level host policy, 2026-12-07).
 * Read directly from storage — shell code must not import lib/rx —
 * in the same pattern lib/proxyGate uses for its issuance header.
 * Keys with the "webos.sys." prefix are never namespaced by
 * lib/users, so a plain read sees the raw value. */
const RX_TOKEN_KEY = "webos.sys.rx.v1";
function storedRxTokenForHost(): string | null {
  try {
    const v = localStorage.getItem(RX_TOKEN_KEY);
    return typeof v === "string" && v.length >= 32 ? v : null;
  } catch {
    return null;
  }
}

const ProxyFrame = forwardRef<ProxyFrameHandle, ProxyFrameProps>(function ProxyFrame(
  props,
  ref,
) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const nonceRef = useRef<string>("");
  if (!nonceRef.current) {
    nonceRef.current =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `nonce-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  const propsRef = useRef(props);
  propsRef.current = props;
  const phaseRef = useRef<ProxyPhase>("starting");
  const readyWaitersRef = useRef<Array<() => void>>([]);
  const engineWaitersRef = useRef<Array<() => void>>([]);
  const pendingRef = useRef(new Map<number, PendingCall>());
  const callSeqRef = useRef(0);
  const lastInitialUrlRef = useRef(props.initialUrl);
  const initSentRef = useRef(false);
  /** The URL the init message actually carried (props may move on
   *  while the host is still starting; the difference is navigated
   *  when the host reports ready). */
  const initUrlRef = useRef("");
  /** One silent host reload per error episode (see the state
   *  handler). */
  const errorRetriedRef = useRef(false);
  /** Proxy-host fallback candidates for this mount, in try order
   *  (remembered winner first; same-origin entries already filtered
   *  by orderedProxyOrigins). Fixed per mount: a hard reset /
   *  remount re-reads the remembered winner. */
  const candidatesRef = useRef<string[] | null>(null);
  if (!candidatesRef.current) {
    const ordered = orderedProxyOrigins();
    candidatesRef.current = ordered.length > 0 ? ordered : [PROXY_ORIGIN];
  }
  const candidateIdxRef = useRef(0);
  /** Bumped per load attempt (candidate switch / silent reload) so
   *  timers and in-flight init composition from a superseded
   *  attempt can tell they are stale. */
  const attemptRef = useRef(0);
  const detachRef = useRef<(() => void) | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const initFallbackRef = useRef<number | null>(null);
  /** The current candidate's host page answered (host-ready or a
   *  state report) — distinguishes a blocked origin from a slow
   *  boot in the watchdog. */
  const hostAnsweredRef = useRef(false);
  /** 2026-12-30 analytics gaps: proxy-host start time / once-per-episode flag. */
  const hostStartRef = useRef(0);
  const hostReportedRef = useRef(false);
  const reportHostOutcome = (ok: boolean) => {
    if (hostReportedRef.current) return;
    hostReportedRef.current = true;
    const start = hostStartRef.current || Date.now();
    trackProxyHostResult(ok, Math.max(0, Date.now() - start));
  };

  const post = (msg: HostMessage) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    postToHost(win, msg);
  };

  const sendInit = (attempt: number = attemptRef.current) => {
    initSentRef.current = true;
    initUrlRef.current = propsRef.current.initialUrl;
    // The init message carries the host's Wisp endpoints, which
    // since 2026-11-28 come from the proxy-gate session (they are
    // no longer written in the bundle). Make sure the session
    // exists before composing the config; the gate call is cached,
    // so repeat inits are cheap. A gate failure still sends init —
    // the host then fails selection and the existing retry flow
    // runs, exactly like a Wisp outage.
    void ensureGate()
      .catch(() => undefined)
      .then(() => {
        // A candidate switch superseded this attempt while the gate
        // session was being composed; the new attempt sends its own
        // init (host-ready / 800 ms fallback), so do not post this
        // stale one into the next candidate's host.
        if (attempt === attemptRef.current) postInit();
      });
  };

  const lastRxSentRef = useRef<string | null>(null);
  const postInit = () => {
    const p = propsRef.current;
    lastRxSentRef.current = storedRxTokenForHost();
    post({
      ns: "webos-proxy",
      type: "init",
      nonce: nonceRef.current,
      config: {
        endpoints: getHostWispEndpoints(),
        // Entitlement mirror for the host's gate issuance (see
        // storedRxTokenForHost above). Null when no entitlement is
        // stored; the host clears its mirror in that case.
        rxToken: storedRxTokenForHost(),
        // InstaBox-only flavor: the "off" sentinel disables the
        // native-TLS relay inside the host's transports, so proxied
        // pages ride Wisp (the self-hosted route) for every host.
        relayUrl: IS_INSTABOX_FLAVOR ? "off" : RELAY_URL,
        // General browsing relay + path mode (2026-12-08): the
        // Wisp-independent second path. Same "off" pinning as the
        // native relay in the InstaBox-only flavor.
        browseRelayUrl: IS_INSTABOX_FLAVOR ? "off" : BROWSE_URL,
        // Relay/browse candidate lists (2026-12-31): the host's
        // relay legs can move to the next address when one is
        // blocked. Empty in the InstaBox-only flavor so the arrays
        // cannot bypass the "off" pinning above.
        relayUrls: IS_INSTABOX_FLAVOR ? [] : RELAY_URLS,
        browseRelayUrls: IS_INSTABOX_FLAVOR ? [] : BROWSE_URLS,
        pathMode: p.pathMode ?? getPathMode(),
        engine: p.initialEngine ?? getTransportEngine(),
        manualLock: hasManualEngineChoice(),
        bridge: p.bridge,
        probeSelectors: p.probeSelectors ?? [],
        probeTexts: p.probeTexts ?? [],
        probeIntervalMs: p.probeIntervalMs ?? 2000,
        probeTextOnSearchOnly: p.probeTextOnSearchOnly ?? false,
        autoHeal: p.autoHeal ?? false,
        allow: p.allow ?? "",
        initialUrl: p.initialUrl,
      },
    });
  };

  // Gate warm-up (2026-12-03, load-feel rework): init cannot be
  // composed until the gate session's endpoint map exists, and the
  // issuance includes a proof-of-work grind. Start it the moment
  // the frame mounts so it overlaps the host page's own load and
  // prestage, instead of only beginning when the host answers and
  // sendInit runs. sendInit's own ensureGate() call reuses this
  // in-flight issuance.
  useEffect(() => {
    void ensureGate().catch(() => undefined);
  }, []);

  // Entitlement changes (claim / clear in any app) are pushed to
  // the host so its gate tokens pick the claim up without waiting
  // for a remount. The event name is lib/rx's change event, matched
  // as a literal — shell code must not import lib/rx.
  useEffect(() => {
    const fn = () => {
      const v = storedRxTokenForHost();
      if (v === lastRxSentRef.current) return;
      lastRxSentRef.current = v;
      post({ ns: "webos-proxy", type: "rx", nonce: nonceRef.current, rxToken: v });
    };
    window.addEventListener("webos-rx-changed", fn);
    return () => window.removeEventListener("webos-rx-changed", fn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearAttemptTimers() {
    if (watchdogRef.current != null) window.clearTimeout(watchdogRef.current);
    if (initFallbackRef.current != null) window.clearTimeout(initFallbackRef.current);
    watchdogRef.current = null;
    initFallbackRef.current = null;
  }

  /** The current candidate failed (watchdog expiry or a second
   *  host-reported error): advance to the next candidate, or — when
   *  the chain is exhausted — surface the conventional error state
   *  (the caller's Retry remounts the frame and re-reads the
   *  remembered winner). */
  function failAttempt(surfaceError?: string) {
    reportHostOutcome(false);
    const candidates = candidatesRef.current ?? [PROXY_ORIGIN];
    if (candidateIdxRef.current + 1 < candidates.length) {
      errorRetriedRef.current = false;
      phaseRef.current = "starting";
      propsRef.current.onState?.("starting");
      startAttempt(candidateIdxRef.current + 1, true);
      return;
    }
    clearAttemptTimers();
    phaseRef.current = "error";
    propsRef.current.onState?.(
      "error",
      surfaceError ??
        t("プロキシの起動がタイムアウトしました。「再試行」でもう一度試してください。"),
    );
  }

  /** Load (or, for the first attempt, adopt the already-loading)
   *  candidate `idx`: re-attach the validated channel for that
   *  candidate's origin BEFORE pointing the frame at it, re-arm the
   *  800 ms init fallback and the candidate watchdog. The iframe
   *  element itself is never remounted here, so a persistent frame
   *  keeps its identity across candidate switches and tab switches
   *  alike. */
  function startAttempt(idx: number, setSrc: boolean) {
    const candidates = candidatesRef.current ?? [PROXY_ORIGIN];
    const base = candidates[idx] ?? candidates[0];
    candidateIdxRef.current = idx;
    const attempt = ++attemptRef.current;
    initSentRef.current = false;
    hostAnsweredRef.current = false;
    clearAttemptTimers();
    // Each attempt gets its own host-outcome timing window.
    hostStartRef.current = Date.now();
    hostReportedRef.current = false;
    const frame = iframeRef.current;
    const win = frame?.contentWindow;
    if (!frame || !win) return;
    detachRef.current?.();
    detachRef.current = attachHostChannel(win, nonceRef.current, handleHostMessage, base);
    if (setSrc) frame.src = `${base}/`;
    // If the host's ready ping raced past us (fast cache load before
    // the listener attached), send init unprompted — the host
    // validates our origin before accepting it.
    initFallbackRef.current = window.setTimeout(() => {
      if (attempt === attemptRef.current && !initSentRef.current) sendInit(attempt);
    }, 800);
    watchdogRef.current = window.setTimeout(() => {
      if (attempt !== attemptRef.current || phaseRef.current === "ready") return;
      if (!hostAnsweredRef.current) {
        failAttempt();
        return;
      }
      // The host answered but has not reached "ready" yet: give its
      // boot tail the grace window, then move on.
      watchdogRef.current = window.setTimeout(() => {
        if (attempt !== attemptRef.current || phaseRef.current === "ready") return;
        failAttempt();
      }, HOST_READY_GRACE_MS);
    }, HOST_ANSWER_TIMEOUT_MS);
  }

  function handleHostMessage(msg: HostMessage) {
    const p = propsRef.current;
    switch (msg.type) {
      case "host-ready":
        hostAnsweredRef.current = true;
        sendInit();
        break;
      case "state": {
        const phase = msg.phase as ProxyPhase;
        // One silent host reload on an init error, before the
        // error is surfaced: a cold Wisp endpoint (suspended box)
        // can fail the host's first probe while a retry seconds
        // later succeeds — the pre-isolation flow had equivalent
        // resilience via the shell's starting watchdog. The budget
        // resets whenever the host reaches "ready".
        if (phase === "starting") hostAnsweredRef.current = true;
        if (phase === "error" && !errorRetriedRef.current) {
          errorRetriedRef.current = true;
          phaseRef.current = "starting";
          p.onState?.("starting");
          reportHostOutcome(false);
          // Silent reload of the SAME candidate (existing
          // behaviour); startAttempt re-arms the channel, the
          // 800 ms init fallback and the watchdog for it.
          startAttempt(candidateIdxRef.current, true);
          break;
        }
        if (
          phase === "error" &&
          candidateIdxRef.current + 1 < (candidatesRef.current?.length ?? 1)
        ) {
          // Second error on this candidate: the silent reload did
          // not heal it, so advance to the next candidate instead
          // of surfacing the error yet.
          failAttempt(typeof msg.error === "string" ? msg.error : undefined);
          break;
        }
        // Terminal error (chain exhausted): disarm the watchdog so
        // it cannot later overwrite this real error with a timeout.
        if (phase === "error") clearAttemptTimers();
        phaseRef.current = phase;
        p.onState?.(phase, typeof msg.error === "string" ? msg.error : undefined);
        if (phase === "ready") {
          clearAttemptTimers();
          reportHostOutcome(true);
          errorRetriedRef.current = false;
          // Remember the winning candidate so the next mount tries
          // it first.
          rememberProxyOrigin(
            (candidatesRef.current ?? [PROXY_ORIGIN])[candidateIdxRef.current],
          );
          const waiters = readyWaitersRef.current;
          readyWaitersRef.current = [];
          for (const w of waiters) w();
          // A URL change that landed while the host was starting
          // was not navigable then — go there now.
          const want = lastInitialUrlRef.current;
          if (want && want !== initUrlRef.current) {
            post({ ns: "webos-proxy", type: "navigate", nonce: nonceRef.current, url: want });
          }
        }
        break;
      }
      case "open-tab":
        if (typeof msg.url === "string" && /^https?:\/\//i.test(msg.url)) {
          if (p.onOpenTab) {
            p.onOpenTab(msg.url);
          } else {
            // No tab concept in this app: keep the user inside
            // the OS by navigating this frame in place.
            lastInitialUrlRef.current = msg.url;
            post({ ns: "webos-proxy", type: "navigate", nonce: nonceRef.current, url: msg.url });
          }
        }
        break;
      case "nav":
        if (typeof msg.realUrl === "string") {
          p.onNav?.({
            realUrl: msg.realUrl,
            title: typeof msg.title === "string" ? msg.title : "",
            textLen: typeof msg.textLen === "number" ? msg.textLen : 0,
            commanded: !!msg.commanded,
          });
        }
        break;
      case "probe":
        if (msg.probe && typeof msg.probe === "object") {
          p.onProbe?.(msg.probe as unknown as ProxyProbe);
        }
        break;
      case "download-link":
        if (typeof msg.url === "string" && /^https?:\/\//i.test(msg.url)) {
          // dl-cookie1: the host forwards the site's cookies too.
          p.onDownloadLink?.(
            msg.url,
            typeof msg.cookie === "string" && msg.cookie ? msg.cookie : undefined,
          );
        }
        break;
      case "download-blob":
        if (msg.blob instanceof Blob) {
          p.onDownloadBlob?.(
            typeof msg.name === "string" ? msg.name : "download",
            msg.blob,
          );
        }
        break;
      case "save-blob":
        if (msg.blob instanceof Blob) {
          p.onSaveBlob?.(
            typeof msg.name === "string" ? msg.name : "download",
            msg.blob,
            msg.bytes instanceof Uint8Array ? msg.bytes : undefined,
          );
        }
        break;
      case "relay-stats": {
        // 2026-12-30 analytics gaps: aggregated relay leg counts from the
        // proxy host (wisp / browse / fetch / hedge / fails). Numbers only.
        const legs = msg.legs;
        if (legs && typeof legs === "object") {
          for (const [k, v] of Object.entries(legs as Record<string, unknown>)) {
            if (typeof v === "number" && Number.isFinite(v) && v > 0) {
              trackProxyLeg(k, true, v);
            }
          }
        }
        if (typeof msg.fails === "number" && Number.isFinite(msg.fails) && msg.fails > 0) {
          trackProxyLeg("other", false, msg.fails);
        }
        break;
      }
      case "engine":
        if (msg.engine === "epoxy" || msg.engine === "libcurl") {
          const ep = msg.endpoint as ProxyEndpointInfo | undefined;
          p.onEngine?.(msg.engine, ep ?? { id: "", label: "", url: "" });
          const waiters = engineWaitersRef.current;
          engineWaitersRef.current = [];
          for (const w of waiters) w();
        }
        break;
      case "find-result":
      case "reader-result":
      case "screenshot-result": {
        const id = msg.id as number;
        const pending = pendingRef.current.get(id);
        if (!pending) break;
        pendingRef.current.delete(id);
        window.clearTimeout(pending.timer);
        if (msg.type === "find-result") {
          (pending.resolve as (v: boolean) => void)(!!msg.found);
        } else if (msg.type === "reader-result") {
          const text = typeof msg.text === "string" ? msg.text : "";
          (pending.resolve as (v: { title: string; text: string } | null) => void)(
            text ? { title: typeof msg.title === "string" ? msg.title : "", text } : null,
          );
        } else {
          (pending.resolve as (v: Blob | null) => void)(
            msg.blob instanceof Blob ? msg.blob : null,
          );
        }
        break;
      }
      default:
        break;
    }
  }

  useEffect(() => {
    // Adopt the frame already loading the first candidate (JSX src
    // below); candidate switches and silent reloads go through
    // startAttempt with setSrc.
    startAttempt(0, false);
    return () => {
      attemptRef.current += 1;
      clearAttemptTimers();
      detachRef.current?.();
      detachRef.current = null;
      for (const pending of pendingRef.current.values()) {
        window.clearTimeout(pending.timer);
      }
      pendingRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Later changes of the target URL (address-bar navigation, or a
  // tab switch of a persistent frame) become navigate commands once
  // the host is up. An empty initialUrl (start page / gated URL)
  // sends nothing and leaves lastInitialUrlRef pointing at the URL
  // the frame actually holds, so coming back to the same URL does
  // not reload the page the frame is still showing.
  useEffect(() => {
    if (!props.initialUrl) return;
    if (props.initialUrl === lastInitialUrlRef.current) return;
    lastInitialUrlRef.current = props.initialUrl;
    if (phaseRef.current === "ready") {
      post({ ns: "webos-proxy", type: "navigate", nonce: nonceRef.current, url: props.initialUrl });
    }
  }, [props.initialUrl]);

  const call = <T,>(type: string, extra: Record<string, unknown>, timeoutMs: number, fallback: T): Promise<T> => {
    const id = ++callSeqRef.current;
    return new Promise<T>((resolve) => {
      const timer = window.setTimeout(() => {
        pendingRef.current.delete(id);
        resolve(fallback);
      }, timeoutMs);
      pendingRef.current.set(id, {
        resolve: resolve as (value: never) => void,
        timer,
      });
      post({ ns: "webos-proxy", type, nonce: nonceRef.current, id, ...extra });
    });
  };

  useImperativeHandle(ref, () => ({
    navigate: (url: string) => {
      lastInitialUrlRef.current = url;
      post({ ns: "webos-proxy", type: "navigate", nonce: nonceRef.current, url });
    },
    reloadFrame: () => post({ ns: "webos-proxy", type: "reload", nonce: nonceRef.current }),
    setEngine: (engine: TransportEngine) => {
      post({ ns: "webos-proxy", type: "set-engine", nonce: nonceRef.current, engine });
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 25000);
        engineWaitersRef.current.push(() => {
          window.clearTimeout(timer);
          resolve();
        });
      });
    },
    refreshTransport: () => {
      post({ ns: "webos-proxy", type: "refresh-transport", nonce: nonceRef.current });
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 25000);
        engineWaitersRef.current.push(() => {
          window.clearTimeout(timer);
          resolve();
        });
      });
    },
    setPathMode: (mode: PathMode) => {
      post({ ns: "webos-proxy", type: "set-path-mode", nonce: nonceRef.current, pathMode: mode });
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 25000);
        engineWaitersRef.current.push(() => {
          window.clearTimeout(timer);
          resolve();
        });
      });
    },
    resetHost: () => post({ ns: "webos-proxy", type: "reset-host", nonce: nonceRef.current }),
    find: (query: string, backwards: boolean) =>
      call<boolean>("find", { query, backwards }, 5000, false),
    reader: () => call<{ title: string; text: string } | null>("reader", {}, 10000, null),
    screenshot: () => call<Blob | null>("screenshot", {}, 30000, null),
    ready: () => {
      if (phaseRef.current === "ready") return Promise.resolve();
      return new Promise<void>((resolve) => {
        readyWaitersRef.current.push(resolve);
      });
    },
  }));

  return (
    <iframe
      ref={iframeRef}
      src={`${candidatesRef.current?.[0] ?? PROXY_ORIGIN}/`}
      title={props.title}
      className={props.className}
      style={props.style}
      allow={props.allow}
      allowFullScreen
      // Escape containment (2026-12-02): proxied documents are
      // same-origin with the host page and could otherwise navigate
      // the top-level tab (target=_top links, frame-buster scripts),
      // open real browser tabs (target=_blank / window.open), or
      // replace the host document (target=_parent) — every one of
      // those lands the user on the proxy origin's guidance page,
      // because at top level that origin has no controlling
      // service worker (storage partitioning). Withholding
      // allow-top-navigation and allow-popups makes the browser
      // refuse all of them; the host intercepts the attempts and
      // hands them back as "open-tab" so the links still work
      // inside the OS. allow-same-origin + allow-scripts keep the
      // host itself fully functional (service worker registration,
      // Bare-Mux workers, postMessage) — verified against the
      // production host build in the local escape harness.
      sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals"
    />
  );
});

export default ProxyFrame;
