import type { DevProject } from "./devProjects";

/**
 * Compose a Dev Studio project into ONE self-contained HTML
 * document for an iframe (preview + installed-app runner).
 *
 * The entry document is index.html (or the first .html file).
 * Project files referenced as <link rel="stylesheet" href="name">
 * or <script src="name"></script> are inlined in place; any CSS /
 * JS file the entry never references is appended (styles to the
 * head, scripts to the end of the body) so single-file-minded
 * projects "just work".
 *
 * With `consoleBridge`, a small script is injected first that
 * forwards console output and errors to the parent window via
 * postMessage ({__devstudioConsole: true, level, text}) — the
 * studio's console panel listens for it. Installed apps run
 * without the console bridge.
 *
 * The OS API bridge (`osBridge`, on unless explicitly disabled)
 * is a separate, always-available script injected alongside it:
 * it defines `window.webos` inside the app (toast / beep /
 * getData / setData / getUser / openApp) and talks to the parent
 * window over postMessage using the "webos-bridge-v1" protocol
 * (namespaced request/response pairs with a per-call id and a
 * client-side timeout). The bridge itself holds no power: the
 * parent (lib/webosHost.ts) validates the sender window and
 * every argument before doing anything, and the sandboxed app
 * still cannot touch OS storage or the DOM directly. The bridge
 * is injected at compose time only — saved project files are
 * never modified.
 */

/** Protocol tag shared with the parent-side host (lib/webosHost.ts). */
export const WEBOS_BRIDGE_NS = "webos-bridge-v1";

const OS_BRIDGE = `<script>
(function () {
  if (window.webos) return;
  var NS = "webos-bridge-v1";
  var TIMEOUT_MS = 5000;
  var seq = 0;
  var pending = {};
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.__webosBridge !== NS || d.kind !== "response") return;
    var p = pending[d.id];
    if (!p) return;
    delete pending[d.id];
    clearTimeout(p.timer);
    if (d.ok) p.resolve(d.result);
    else p.reject(new Error(typeof d.error === "string" ? d.error : "webos: request failed"));
  });
  function call(method, params) {
    return new Promise(function (resolve, reject) {
      var id = "w" + (++seq) + "-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e9).toString(36);
      var timer = setTimeout(function () {
        if (pending[id]) { delete pending[id]; reject(new Error("webos." + method + ": timed out")); }
      }, TIMEOUT_MS);
      pending[id] = { resolve: resolve, reject: reject, timer: timer };
      try {
        parent.postMessage({ __webosBridge: NS, kind: "request", id: id, method: method, params: params || {} }, "*");
      } catch (err) {
        clearTimeout(timer);
        delete pending[id];
        reject(err);
      }
    });
  }
  window.webos = {
    toast: function (message) { return call("toast", { message: String(message) }); },
    beep: function (freq, ms) { return call("beep", { freq: freq, ms: ms }); },
    getData: function (key) { return call("getData", { key: String(key) }); },
    setData: function (key, value) { return call("setData", { key: String(key), value: value }); },
    getUser: function () { return call("getUser", {}); },
    openApp: function (appId) { return call("openApp", { appId: String(appId) }); }
  };
})();
</script>`;

const BRIDGE = `<script>
(function () {
  function send(level, args) {
    try {
      var text = Array.prototype.map.call(args, function (a) {
        if (typeof a === "string") return a;
        try { return JSON.stringify(a); } catch (e) { return String(a); }
      }).join(" ");
      parent.postMessage({ __devstudioConsole: true, level: level, text: text }, "*");
    } catch (e) { /* the preview may be gone */ }
  }
  ["log", "info", "warn", "error", "debug"].forEach(function (lv) {
    var orig = console[lv] ? console[lv].bind(console) : function () {};
    console[lv] = function () { send(lv, arguments); orig.apply(null, arguments); };
  });
  window.addEventListener("error", function (e) {
    send("error", [(e.message || "error") + (e.filename ? " (" + e.filename + ":" + e.lineno + ")" : "")]);
  });
  window.addEventListener("unhandledrejection", function (e) {
    send("error", ["unhandledrejection: " + String(e.reason && e.reason.message ? e.reason.message : e.reason)]);
  });
})();
</script>`;

function escapeJs(js: string): string {
  // An inlined script must not be able to close its own tag.
  return js.replace(/<\/script/gi, "<\\/script");
}

function escapeCss(css: string): string {
  return css.replace(/<\/style/gi, "<\\/style");
}

export function composeProjectHtml(
  project: DevProject,
  opts: { consoleBridge?: boolean; osBridge?: boolean } = {},
): string {
  const files = project.files;
  const entry =
    files.find((f) => f.name.toLowerCase() === "index.html") ??
    files.find((f) => f.name.toLowerCase().endsWith(".html"));
  let html =
    entry?.content ??
    "<!doctype html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n<title>app</title>\n</head>\n<body>\n</body>\n</html>";

  const used = new Set<string>();
  if (entry) used.add(entry.name);

  // Inline referenced stylesheets, then scripts.
  for (const f of files) {
    if (!f.name.toLowerCase().endsWith(".css")) continue;
    const linkRe = new RegExp(
      `<link[^>]*href=["']${f.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`,
      "i",
    );
    if (linkRe.test(html)) {
      html = html.replace(linkRe, `<style>\n${escapeCss(f.content)}\n</style>`);
      used.add(f.name);
    }
  }
  for (const f of files) {
    if (!f.name.toLowerCase().endsWith(".js")) continue;
    const srcRe = new RegExp(
      `<script[^>]*src=["']${f.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>(\\s*)</script>`,
      "i",
    );
    if (srcRe.test(html)) {
      html = html.replace(srcRe, `<script>\n${escapeJs(f.content)}\n</script>`);
      used.add(f.name);
    }
  }

  // Append unreferenced CSS/JS so nothing is silently dropped.
  const extraCss = files.filter(
    (f) => f.name.toLowerCase().endsWith(".css") && !used.has(f.name),
  );
  const extraJs = files.filter(
    (f) => f.name.toLowerCase().endsWith(".js") && !used.has(f.name),
  );
  if (extraCss.length > 0) {
    const block = extraCss
      .map((f) => `<style>\n${escapeCss(f.content)}\n</style>`)
      .join("\n");
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `${block}\n</head>`);
    else html = block + html;
  }
  if (extraJs.length > 0) {
    const block = extraJs
      .map((f) => `<script>\n${escapeJs(f.content)}\n</script>`)
      .join("\n");
    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, `${block}\n</body>`);
    else html = html + block;
  }

  // Injected bridges go first inside <head> (OS bridge before the
  // console bridge, so console forwarding never wraps bridge code).
  const bridges: string[] = [];
  if (opts.osBridge !== false) bridges.push(OS_BRIDGE);
  if (opts.consoleBridge) bridges.push(BRIDGE);
  if (bridges.length > 0) {
    const block = bridges.join("\n");
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${block}`);
    } else {
      html = block + html;
    }
  }
  return html;
}
