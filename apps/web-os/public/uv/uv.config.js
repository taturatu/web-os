// Ultraviolet configuration for Web OS.
// NOTE: no `bare` server is used — networking is provided by Bare-Mux with
// the Epoxy transport speaking the Wisp protocol to apps/wisp-worker.
/* global Ultraviolet */
self.__uv$config = {
  prefix: "/service/",
  encodeUrl: Ultraviolet.codec.xor.encode,
  decodeUrl: Ultraviolet.codec.xor.decode,
  handler: "/uv/uv.handler.js",
  client: "/uv/uv.client.js",
  bundle: "/uv/uv.bundle.js",
  config: "/uv/uv.config.js",
  sw: "/uv/uv.sw.js",
};
