// Dedicated-Worker host for the Bare-Mux worker bundle.
//
// Why this exists: Chrome for Android does not implement SharedWorker at
// all, and bare-mux normally runs its worker bundle (/baremux/worker.js)
// as a SharedWorker — the page-side BareMuxConnection dereferences the
// bare `SharedWorker` global and dies with
// "ReferenceError: SharedWorker is not defined" there.
//
// The bundle's protocol is port-based, though: it registers
// `self.onconnect` and speaks to each client over the MessagePort of its
// connect event. A dedicated worker can play host instead. Every
// { type: "bare-mux:request-port" } message from the page creates a fresh
// MessageChannel, feeds port1 to the bundle's onconnect as a synthetic
// connect event, and hands port2 back to the requester. The page passes
// those ports straight to BareMuxConnection / BareClient (bare-mux
// accepts a MessagePort or Promise<MessagePort> in place of a worker
// path) and also answers the UV service worker's "getPort" requests with
// them. Transport state lives in this worker's globals, so all ports
// share the one configured transport — exactly the SharedWorker topology,
// with this page as the worker's only owner.
//
// Hand-written file: scripts/copy-assets.mjs only refreshes worker.js
// from node_modules and must not overwrite this one.
// build: 2026-11-24 sw-fallback1
importScripts("/baremux/worker.js");

self.onmessage = (event) => {
  const data = event.data;
  if (!data || data.type !== "bare-mux:request-port") return;
  const channel = new MessageChannel();
  // The bundle assigned self.onconnect when it was imported above.
  self.onconnect({ ports: [channel.port1] });
  self.postMessage({ type: "bare-mux:port", port: channel.port2 }, [channel.port2]);
};
