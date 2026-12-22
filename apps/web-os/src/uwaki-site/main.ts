/**
 * Standalone proxy viewer for 「浮気した夫に全部吐かせる」
 * (https://yoshitakeapp.com/games/uwaki-jinmon/) — user request
 * 2026-12-11: "これをプロキシで開くだけのサイト作って".
 *
 * A minimal shell for the origin-isolated proxy host. It mints
 * this origin's gate session (the relay hands this origin the
 * InstaBox-only endpoint map — self-hosted direct route with the
 * Cloudflare Wisp fallback, native relay off — so traffic never
 * touches the home/tablet exit), embeds the proxy host page,
 * and sends the standard init with the game as the initial URL.
 * Everything else (Ultraviolet, transports, Wisp) is the proxy
 * host's own stack, exactly as in the Web OS shells; this page
 * only mirrors the small part of ProxyFrame the single-game
 * use needs (init, one silent host reload on an init error,
 * open-tab kept in place).
 */
import {
  attachHostChannel,
  postToHost,
  getHostWispEndpoints,
  PROXY_HOST_URL,
  RELAY_URL,
  BROWSE_URL,
  type HostMessage,
} from "../lib/proxyBridge";
import { ensureGate } from "../lib/proxyGate";
import { getTransportEngine } from "../lib/proxy";

const GAME_URL = "https://yoshitakeapp.com/games/uwaki-jinmon/";

const app = document.getElementById("app");
const note = document.getElementById("note");
const noteText = document.getElementById("note-text");
if (!app || !note || !noteText) throw new Error("missing root elements");
const noteBox = note;
const noteLabel = noteText;

const nonce =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `nonce-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const frame = document.createElement("iframe");
frame.src = PROXY_HOST_URL;
frame.title = "浮気した夫に全部吐かせる";
frame.allowFullscreen = true;
// Same escape containment as the shells' ProxyFrame: the proxied
// document is same-origin with the host page and must not be
// able to navigate the top-level tab or open real browser tabs.
frame.setAttribute(
  "sandbox",
  "allow-scripts allow-same-origin allow-forms allow-downloads allow-modals",
);
app.appendChild(frame);

let initSent = false;
let errorRetried = false;

function post(msg: HostMessage): void {
  const win = frame.contentWindow;
  if (!win) return;
  postToHost(win, msg);
}

function postInit(): void {
  post({
    ns: "webos-proxy",
    type: "init",
    nonce,
    config: {
      endpoints: getHostWispEndpoints(),
      rxToken: null,
      // Relay leg first (2026-12-11 fix): the game preloads
      // ~390 voice clips (≈17MB, fetched 6 at a time) before
      // its start button enables, and on the Wisp legs the
      // per-request latency stretched that past what a user
      // will wait for (「押せない」). The relay Worker's egress
      // is Cloudflare — never the home/tablet exit — and Wisp
      // stays as the fallback leg.
      relayUrl: RELAY_URL,
      browseRelayUrl: BROWSE_URL,
      pathMode: "relay",
      engine: getTransportEngine(),
      manualLock: false,
      bridge: "service",
      probeSelectors: [],
      probeTexts: ["浮気した夫に全部吐かせる"],
      probeIntervalMs: 2000,
      autoHeal: false,
      allow: "",
      initialUrl: GAME_URL,
    },
  });
}

function sendInit(): void {
  initSent = true;
  // The init message carries the gate session's endpoint map;
  // make sure the session exists first (cached, so repeats are
  // cheap). A gate failure still sends init — the host then
  // fails selection and the error flow below runs.
  void ensureGate()
    .catch(() => undefined)
    .then(() => postInit());
}

function showError(message: string): void {
  noteLabel.textContent = message;
  if (!noteBox.querySelector("button")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "再試行";
    btn.addEventListener("click", () => location.reload());
    noteBox.appendChild(btn);
  }
  noteBox.hidden = false;
}

const win = frame.contentWindow;
if (win) {
  attachHostChannel(win, nonce, (msg) => {
    switch (msg.type) {
      case "host-ready":
        sendInit();
        break;
      case "state": {
        if (msg.phase === "ready") {
          errorRetried = false;
          noteBox.hidden = true;
        } else if (msg.phase === "error") {
          // One silent host reload per error episode, like the
          // shells: a cold Wisp endpoint can fail the first
          // probe while a retry seconds later succeeds.
          if (!errorRetried) {
            errorRetried = true;
            initSent = false;
            frame.src = PROXY_HOST_URL;
          } else {
            showError(
              typeof msg.error === "string" && msg.error
                ? `読み込みに失敗しました（${msg.error}）`
                : "読み込みに失敗しました",
            );
          }
        }
        break;
      }
      case "open-tab":
        // No tab concept here: keep the user inside the game
        // frame by navigating it in place.
        if (typeof msg.url === "string" && /^https?:\/\//i.test(msg.url)) {
          post({ ns: "webos-proxy", type: "navigate", nonce, url: msg.url });
        }
        break;
      default:
        break;
    }
  });
}

// If the host's ready ping raced past the listener (fast cache
// load), send init unprompted — the host validates our origin
// before accepting it.
window.setTimeout(() => {
  if (!initSent) sendInit();
}, 800);
