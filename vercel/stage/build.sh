#!/bin/sh
# Vercel build for Web OS (project "stage") — ENTRANCE ONLY.
# 2026-12-29 emergency: Fast Origin Transfer hit 90% of the 10GB free
# tier. The 79MB body is no longer deployed to Vercel at all (not even
# as last fallback): this origin serves only the tiny entrance, a
# kill-switch sw.js for returning SW users, and redirects (vercel.json)
# sending every asset path to the normal Cloudflare origin.
set -eu
rm -rf dist .src .src.tgz
mkdir -p dist
cp entrance.html dist/index.html
cat > dist/sw.js <<'SW'
// Kill switch (2026-12-29): unregister + clear caches + reload clients
// so old Web OS service workers stop fetching assets from Vercel.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil((async function () {
    try { var ks = await caches.keys(); await Promise.all(ks.map(function (k) { return caches.delete(k); })); } catch (err) {}
    try { await self.registration.unregister(); } catch (err) {}
    var cs = await self.clients.matchAll({ type: "window" });
    cs.forEach(function (c) { try { c.navigate(c.url); } catch (err) {} });
  })());
});
SW
echo "built: entrance-only, $(find dist -type f | wc -l) files, entrance $(wc -c < dist/index.html) bytes"
