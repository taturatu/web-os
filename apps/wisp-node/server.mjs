// Wisp server on Muse's own VM (verification build, not a permanent install).
//
// Outbound TCP from this VM is intercepted by the egress, so destination
// sockets are opened through the HTTP CONNECT proxy from the environment
// (HTTPS_PROXY / https_proxy). wisp-js lets us inject a custom TCPSocket
// class per connection (routeRequest conn_options), which is what
// ProxyTCPSocket below does: plain net.Socket to the proxy, CONNECT
// handshake for the real target, then the socket is handed to wisp as the
// destination stream.
//
// DNS is neutralised (dns_method returns the hostname unchanged) so that the
// proxy — not this VM's resolver — resolves destination names.

import http from "node:http";
import net from "node:net";

const { server: wisp, logging } = await import(
  "../../node_modules/@mercuryworkshop/wisp-js/src/entrypoints/server.mjs"
);
const { AsyncQueue } = await import(
  "../../node_modules/@mercuryworkshop/wisp-js/src/websocket.mjs"
);

// ---------- CONNECT proxy ----------
const proxyRaw =
  process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
if (!proxyRaw) console.error("[wisp-node] no proxy env var set; outbound will likely fail on this VM");
const proxyUrl = proxyRaw ? new URL(proxyRaw) : null;
const proxyHost = proxyUrl?.hostname;
const proxyPort = Number(proxyUrl?.port || 3128);
const proxyAuth = proxyUrl?.username
  ? "Proxy-Authorization: Basic " +
    Buffer.from(`${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`).toString("base64") +
    "\r\n"
  : "";

function connectViaProxy(hostname, port) {
  return new Promise((resolve, reject) => {
    if (!proxyUrl) return reject(new Error("no proxy configured"));
    const socket = new net.Socket();
    socket.setNoDelay(true);
    let headerBuf = Buffer.alloc(0);
    let settled = false;
    const fail = (e) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(e);
      }
    };
    socket.on("error", fail);
    socket.connect({ host: proxyHost, port: proxyPort }, () => {
      socket.write(
        `CONNECT ${hostname}:${port} HTTP/1.1\r\nHost: ${hostname}:${port}\r\n${proxyAuth}Proxy-Connection: keep-alive\r\n\r\n`
      );
    });
    const onData = (data) => {
      headerBuf = Buffer.concat([headerBuf, data]);
      const idx = headerBuf.indexOf("\r\n\r\n");
      if (idx === -1) return;
      const head = headerBuf.subarray(0, idx).toString("latin1");
      const leftover = headerBuf.subarray(idx + 4);
      socket.removeListener("data", onData);
      if (!/^HTTP\/1\.[01] 200/.test(head)) {
        fail(new Error(`CONNECT ${hostname}:${port} failed: ${head.split("\r\n")[0]}`));
        return;
      }
      settled = true;
      console.log(`[tunnel] established -> ${hostname}:${port}`);
      resolve({ socket, leftover });
    };
    socket.on("data", onData);
  });
}

// ---------- TCPSocket implementation for wisp-js (same shape as NodeTCPSocket) ----------
class ProxyTCPSocket {
  constructor(hostname, port) {
    this.hostname = hostname;
    this.port = port;
    this.recv_buffer_size = 128;
    this.socket = null;
    this.paused = false;
    this.connected = false;
    this.data_queue = new AsyncQueue(this.recv_buffer_size);
  }

  async connect(_ip_override = null) {
    const { socket, leftover } = await connectViaProxy(this.hostname, this.port);
    this.socket = socket;
    this.connected = true;
    if (leftover.length) this.data_queue.put(leftover);
    socket.on("data", (data) => this.data_queue.put(data));
    socket.on("close", () => {
      this.data_queue.close();
      this.socket = null;
    });
    socket.on("error", (error) => {
      console.warn(`[wisp-node] tcp stream to ${this.hostname} error: ${error.message}`);
    });
    socket.on("end", () => {
      if (!this.socket) return;
      this.socket.destroy();
      this.socket = null;
    });
  }

  async recv() {
    return await this.data_queue.get();
  }

  async send(data) {
    await new Promise((resolve) => {
      this.socket.write(data, resolve);
    });
  }

  async close() {
    if (!this.socket) return;
    this.socket.end();
    this.socket = null;
  }

  pause() {
    if (this.socket && this.data_queue.size >= this.data_queue.max_size) {
      this.socket.pause();
      this.paused = true;
    }
  }
  resume() {
    if (!this.socket) return;
    if (this.paused) {
      this.socket.resume();
      this.paused = false;
    }
  }
}

// ---------- HTTP / Wisp server ----------
logging.set_level(logging.INFO);
wisp.options.dns_method = async (hostname) => hostname; // let the proxy resolve
wisp.options.wisp_version = 1; // match the web-os client (epoxy / wisp v1)

const PORT = Number(process.env.WISP_NODE_PORT || 4001);
const httpServer = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "web-os-wisp-node", protocol: "wisp-v1" }));
    return;
  }
  res.writeHead(200, { "content-type": "text/plain" });
  res.end("web-os wisp node server (verification build)\n");
});
httpServer.on("upgrade", (req, socket, head) => {
  wisp.routeRequest(req, socket, head, { TCPSocket: ProxyTCPSocket });
});
httpServer.listen(PORT, "127.0.0.1", () => {
  console.log(`[wisp-node] listening on http://127.0.0.1:${PORT} (ws path: /wisp/)`);
});
