# Web OS — a desktop in the browser, on the Cloudflare free tier

A browser-based desktop environment with two real apps:

1. **Web Browser** — Ultraviolet service-worker proxy + Bare-Mux, transported
   over the **Wisp protocol** to a Cloudflare Worker relay, so sites that
   normally block framing/CORS can be browsed.
2. **Linux** — the **v86** x86 emulator (WebAssembly) booting a minimal
   Buildroot Linux, with an xterm.js serial console and IndexedDB snapshots.

Everything runs on free tiers: Cloudflare Pages (static hosting) + one
Cloudflare Worker (Wisp relay). No paid features are used.

## Layout

```
apps/
  web-os/       React + TypeScript + Vite + Tailwind CSS frontend (Pages)
  wisp-worker/  Cloudflare Worker implementing the Wisp v1 protocol
scripts/
  setup-v86.mjs downloads BIOS/Linux assets (delegates into apps/web-os)
```

## Quick start (local)

```bash
npm install          # once, at the repo root (npm workspaces)
npm run setup:v86    # download SeaBIOS/VGA BIOS + Buildroot ISO into public/
npm run dev          # starts BOTH: wrangler dev (port 8788) + vite (port 5173)
```

Then open <http://localhost:5173>.

- Double-click the 🌐 **Web Browser** icon (or use the Start menu).
- Double-click 🐧 **Linux (v86)** and press **Start Linux**.

The frontend defaults to `ws://localhost:8788/wisp/` in dev. To point it
elsewhere, copy `apps/web-os/.env.example` to `apps/web-os/.env` and set
`VITE_WISP_URL` (and `VITE_WISP_TOKEN` if the worker has a token configured).

## How the browser proxy works

```
iframe ── Ultraviolet (service worker, /sw.js, prefix /service/)
       ── Bare-Mux v2 (SharedWorker, /baremux/worker.js)
       ── Epoxy transport (/epoxy/index.mjs)  ── Wisp over WebSocket ──▶
       apps/wisp-worker  ── cloudflare:sockets connect() ──▶ target site
```

**Why Epoxy?** `@mercuryworkshop/wisp-js` provides a Wisp *client connection*
and WebSocket polyfill, but it does not export a Bare-Mux-compatible
transport object. Epoxy (`@mercuryworkshop/epoxy-transport`, by the same
MercuryWorkshop team) is exactly that transport, and its whole job is
speaking Wisp to a Wisp server (with epoxy-tls encryption on top). So the
traffic still goes browser → Wisp → our Worker → target, as intended.
`wisp-js` remains a dependency, and the worker implements the packet format
defined by its source (`src/packet.mjs`):

| Type | Name     | Payload |
|------|----------|---------|
| 0x01 | CONNECT  | stream_type u8 (1=TCP), **port u16 little-endian**, hostname UTF-8 |
| 0x02 | DATA     | raw bytes |
| 0x03 | CONTINUE | buffer_remaining u32 LE (server sends 128 initially, per stream) |
| 0x04 | CLOSE    | reason u8 |

## Wisp worker security (anti-abuse)

Free-tier quota protection is built into `apps/wisp-worker/src/index.ts`:

- A WebSocket upgrade to `/wisp/` (trailing slash optional) is accepted only
  when **either** the `Origin` header exactly matches an entry of
  `ALLOWED_ORIGINS` (comma-separated) **or** `?token=` equals `WISP_TOKEN`.
- If `WISP_TOKEN` is unset, only the Origin check applies. If **neither** is
  configured, only `localhost`/`127.0.0.1` origins are allowed.
- Private/loopback IP literals and `*.local`/`*.internal` hostnames are
  refused (SSRF hygiene); UDP streams are refused (TCP only).
- `/health` returns `{"ok":true}`; `/` returns a short description.

Configure for production:

```bash
cd apps/wisp-worker
npx wrangler secret put WISP_TOKEN        # pick a long random value
# and set ALLOWED_ORIGINS in wrangler.toml [vars], e.g.
# ALLOWED_ORIGINS = "https://web-os.pages.dev"
```

## Linux (v86) details

- Engine: npm `v86` package; `libv86` is bundled by Vite, `v86.wasm` is
  copied to `public/v86/` by `scripts/copy-assets.mjs` (runs on predev/prebuild).
- BIOS/ISO: `npm run setup:v86` downloads `seabios.bin`, `vgabios.bin` and
  the Buildroot `linux.iso` from the official v86 site (copy.sh). If a file
  is missing at runtime, the app loads the same file from the copy.sh CDN.
- Serial console: guest `serial0-output-byte` events are written to xterm.js;
  keyboard input goes back via `serial0_send`. The VGA screen is the primary
  console of the stock Buildroot image; enable a serial getty in the guest
  to log in from xterm.
- Snapshots: **Save snapshot** stores `emulator.save_state()` in IndexedDB
  (`webos-v86` / `snapshots` / `latest`); **Restore snapshot** feeds it back
  to `restore_state()`. Snapshots only restore into an emulator created with
  the same configuration.
- Networking: v86's `net_device` relay is pointed at the Wisp worker
  (`wisp://…`). v86 speaks Wisp for its virtual NIC and the worker speaks
  standard Wisp v1 TCP, which covers TCP traffic; UDP/DNS behaviour depends
  on the guest and is **experimental, not guaranteed**.

## Required headers

`Cross-Origin-Opener-Policy: same-origin` +
`Cross-Origin-Embedder-Policy: credentialless` are set both in the Vite
dev/preview server (`vite.config.ts`) and for Pages (`public/_headers`).
`credentialless` (rather than `require-corp`) is deliberate: `require-corp`
breaks cross-origin subresources loaded through the proxy, while
`credentialless` still enables `crossOriginIsolated`. `_headers` also sets
`Service-Worker-Allowed: /` and `no-cache` for `/sw.js` and `/uv/*`.

## ⚠️ Standing rule: every improvement deploys to BOTH editions

This codebase ships as two production builds that must never drift apart:

| Edition | Pages project | URL | Wisp |
|---|---|---|---|
| Main | `web-os` | https://web-os-8z3.pages.dev | self-hosted primary + Cloudflare Worker fallback |
| Cloudflare-only | `web-os-cf` | https://web-os-cf.pages.dev | Cloudflare Worker only |

The Cloudflare-only edition is the same code built with
`VITE_WISP_ONLY=cloudflare` (see `WISP_ONLY` in
`apps/web-os/src/lib/wisp.ts`): its bundle contains no self-hosted endpoint at
all — no selection, no fallback, no way to switch back.

**Any feature or fix release MUST be deployed to both projects**, via
`bash ~/workspace/tools/pages-deploy/deploy-both.sh` (main first, then
CF-only). Full procedure: `~/workspace/tools/pages-deploy/README.md`.

## Deploy to Cloudflare (free tier)

You need a Cloudflare account; `wrangler login` opens a browser flow.

```bash
# 1. Log in
npx wrangler login

# 2. Deploy the Wisp worker (note the workers.dev URL it prints)
cd apps/wisp-worker
npx wrangler secret put WISP_TOKEN        # optional but recommended
npx wrangler deploy                       # e.g. https://web-os-wisp.<subdomain>.workers.dev

# 3. Build the frontend against the deployed worker and deploy to Pages
cd ../web-os
VITE_WISP_URL=wss://web-os-wisp.<subdomain>.workers.dev/wisp/ \
VITE_WISP_TOKEN=<same token, if set> \
  npm run build
npx wrangler pages deploy dist --project-name web-os
```

Also add your Pages origin (e.g. `https://web-os.pages.dev`) to
`ALLOWED_ORIGINS` in `apps/wisp-worker/wrangler.toml` and redeploy the
worker, otherwise the browser app will get a 403 from the relay.

Shortcuts: `npm run deploy:wisp` and `npm run deploy:web` from the root
(the latter still needs `VITE_WISP_URL` in the environment or `.env`).

## Verified during development

- `npm run build` — succeeds (tsc + vite). Note: Vite warns that
  `node:crypto` / `node:fs/promises` imports inside v86's Node entry are
  externalized for the browser; the browser code path doesn't use them.
- `npm run typecheck:wisp` (`tsc --noEmit`) — succeeds.
- `wrangler dev` + a raw Wisp client: `/health` OK, unauthorized Origin →
  403, initial CONTINUE (buffer 128) received, CONNECT → CONTINUE, DATA
  round-trip works. (In the build sandbox, outbound raw TCP is intercepted
  by the sandbox egress policy, so the *upstream site's* bytes couldn't be
  verified there — the relay itself forwarded bytes both ways; on
  Cloudflare, `connect()` goes straight to the target.)
- The full browser→proxy→site path and the v86 boot need a real browser
  session (service workers / SharedWorker / Wasm) and were not
  headlessly verified here.

## Known limitations

- Ultraviolet/Bare-Mux are deprecated upstream in favour of Scramjet /
  proxy-transports; the pinned versions here are the last stable releases
  and work, but consider migrating later.
- Wisp v2 (INFO handshake, UDP) is not implemented in the worker — v1 only.
- Some sites still detect and refuse proxying; that's inherent to web proxies.
