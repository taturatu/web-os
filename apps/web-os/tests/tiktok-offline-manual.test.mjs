// Tests for TikTok manual offline acquisition (2027-01-01):
//   - URL tab: paste a TikTok URL -> fetch the file -> save it in the
//     on-device offline library (IndexedDB via lib/ttOffline) -> list /
//     play offline (blob URL).
//   - Pro gate is NOT weakened: a new video acquired this way is charged
//     to the same free-tier daily cap (lib/rx, tiktok 30/day) before the
//     download starts, and only on success; Pro / already-counted videos
//     are free; a video already saved offline is not downloaded twice.
//   - lib/ttOffline helpers: URL extraction from pasted share text,
//     author handle parsing, manual source shape, and the download
//     ladder's fallback CDN source leg.
//
// Run with:  cd apps/web-os && node --test tests/tiktok-offline-manual.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

/* ------------------------------------------------------------------ */
/* A. Pure helpers + manual download ladder (bundled with mocks)      */
/* ------------------------------------------------------------------ */

function installFakeIndexedDB() {
  const stores = new Map();
  const storeFor = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };
  const makeReq = (exec) => {
    const r = { result: undefined, error: null, onsuccess: null, onerror: null };
    setTimeout(() => {
      try {
        r.result = exec();
        r.onsuccess?.();
      } catch (e) {
        r.error = e;
        r.onerror?.();
      }
    }, 0);
    return r;
  };
  const indexedDB = {
    open(name) {
      const req = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      setTimeout(() => {
        const db = {
          objectStoreNames: { contains: (n) => stores.has(n) },
          createObjectStore: (n) => storeFor(n),
          close() {},
          transaction(storeName, _mode) {
            const map = storeFor(storeName);
            const t = { oncomplete: null, onerror: null, objectStore: () => api };
            const done = (v) => {
              setTimeout(() => t.oncomplete?.(), 0);
              return v;
            };
            const api = {
              getAll: () => makeReq(() => done([...map.values()])),
              get: (k) => makeReq(() => done(map.get(k))),
              put: (rec) => makeReq(() => done(map.set(rec.id, rec).get(rec.id))),
              delete: (k) => makeReq(() => done(map.delete(k))),
              getKey: (k) => makeReq(() => done(map.has(k) ? k : undefined)),
            };
            return t;
          },
        };
        req.result = db;
        req.onupgradeneeded?.();
        // give the caller a tick to attach handlers on the db request
        setTimeout(() => req.onsuccess?.(), 0);
      }, 0);
      return req;
    },
  };
  globalThis.indexedDB = indexedDB;
  return stores;
}

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "webos-tt-offline-"));

async function bundleTtOffline() {
  const outFile = path.join(outDir, `ttOffline-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  const mockPlugin = {
    name: "mock-deps",
    setup(b) {
      b.onResolve({ filter: /^\.\/(proxyGate|tiktokDl|tiktokAlt)$/ }, (args) => ({
        path: args.path,
        namespace: "mock",
      }));
      b.onLoad({ filter: /.*/, namespace: "mock" }, (args) => {
        if (args.path === "./proxyGate") {
          return {
            loader: "js",
            contents: `
              export function relayEndpoint(p) { return "https://relay.test" + p; }
              export async function gateFetch(url, init) { return globalThis.__ttTest.gateFetch(url, init); }
            `,
          };
        }
        if (args.path === "./tiktokDl") {
          return {
            loader: "js",
            contents: `
              export async function resolveTtDirect(pageUrl) { return globalThis.__ttTest.resolveTtDirect(pageUrl); }
            `,
          };
        }
        return {
          loader: "js",
          contents: `
            export async function resolveTtTunnel(pageUrl) { return globalThis.__ttTest.resolveTtTunnel(pageUrl); }
            export async function getTtBlobUrl(id, tunnel) { return globalThis.__ttTest.getTtBlobUrl(id, tunnel); }
          `,
        };
      });
    },
  };
  await build({
    entryPoints: [path.join(root, "src/lib/ttOffline.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: outFile,
    logLevel: "silent",
    plugins: [mockPlugin],
  });
  return import(pathToFileURL(outFile).href);
}

const fakeStores = installFakeIndexedDB();
const tt = await bundleTtOffline();

const bigBlob = () => new Blob([new Uint8Array(20000)], { type: "video/mp4" });

function resetMock(overrides = {}) {
  const calls = { relayUrls: [], direct: [], tunnel: 0 };
  globalThis.__ttTest = {
    calls,
    async resolveTtDirect(pageUrl) {
      calls.direct.push(pageUrl);
      return overrides.direct ? overrides.direct(pageUrl) : { play: "https://cdn.test/play.mp4", fallback: "https://cdn.test/sd.mp4" };
    },
    async gateFetch(url, init) {
      const body = init?.body ? JSON.parse(init.body) : {};
      calls.relayUrls.push({ url, target: body.url });
      if (overrides.gateFetch) return overrides.gateFetch(url, body);
      return new Response(bigBlob(), { status: 200 });
    },
    async resolveTtTunnel() {
      calls.tunnel += 1;
      throw new Error("tunnel unavailable");
    },
    async getTtBlobUrl() {
      calls.tunnel += 1;
      throw new Error("tunnel unavailable");
    },
  };
  fakeStores.clear();
  return calls;
}

test("extractTtUrl: plain URL, share text around the link, trailing punctuation", () => {
  assert.equal(tt.extractTtUrl("https://www.tiktok.com/@u/video/123"), "https://www.tiktok.com/@u/video/123");
  assert.equal(
    tt.extractTtUrl("見てこれ https://vm.tiktok.com/ZMabc123/ すごい"),
    "https://vm.tiktok.com/ZMabc123/",
  );
  assert.equal(tt.extractTtUrl("（https://www.tiktok.com/@u/video/123）"), "https://www.tiktok.com/@u/video/123");
  assert.equal(tt.extractTtUrl("   "), "");
});

test("ttOfflineSourceFromUrl: manual source carries the page URL and author handle", () => {
  const s = tt.ttOfflineSourceFromUrl({
    id: "7412345678901234567",
    pageUrl: "https://www.tiktok.com/@some.user/video/7412345678901234567",
    title: " タイトル ",
    cover: "https://img.test/c.jpg",
  });
  assert.equal(s.video_id, "7412345678901234567");
  assert.equal(s.title, "タイトル");
  assert.equal(s.cover, "https://img.test/c.jpg");
  assert.equal(s.play, "", "no play URL up front: ladder resolves the page URL");
  assert.equal(s.alt.pageUrl, "https://www.tiktok.com/@some.user/video/7412345678901234567");
  assert.equal(s.author.unique_id, "some.user");
  assert.equal(s.author.nickname, "some.user");
  const named = tt.ttOfflineSourceFromUrl({
    id: "1",
    pageUrl: "https://www.tiktok.com/@x/video/1",
    authorName: "投稿者名",
  });
  assert.equal(named.author.nickname, "投稿者名");
  assert.equal(tt.ttAuthorFromPageUrl("https://www.tiktok.com/"), "");
});

test("downloadTtOffline (manual): resolves the pasted page URL and stores the bytes in IndexedDB", async () => {
  const calls = resetMock();
  const src = tt.ttOfflineSourceFromUrl({
    id: "7412345678901234567",
    pageUrl: "https://www.tiktok.com/@some.user/video/7412345678901234567",
    title: "マニュアル取得",
    cover: "https://img.test/c.jpg",
    authorName: "投稿者",
  });
  const meta = await tt.downloadTtOffline(src);
  assert.deepEqual(calls.direct, ["https://www.tiktok.com/@some.user/video/7412345678901234567"]);
  assert.equal(calls.relayUrls.length, 1);
  assert.ok(calls.relayUrls[0].url.endsWith("/ttdl"));
  assert.equal(calls.relayUrls[0].target, "https://cdn.test/play.mp4");
  assert.equal(calls.tunnel, 0, "no tunnel needed when the direct CDN leg works");
  assert.equal(meta.id, "7412345678901234567");
  assert.equal(meta.title, "マニュアル取得");
  assert.equal(meta.authorId, "some.user");
  assert.equal(meta.authorName, "投稿者");
  assert.equal(meta.size, 20000);
  assert.ok(meta.savedAt > 0);

  const listed = await tt.listTtOffline();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, meta.id);
  const stored = await tt.getTtOfflineBlob(meta.id);
  assert.equal(stored.size, 20000);
  assert.equal(await tt.isTtOfflineSaved(meta.id), true);
  await tt.deleteTtOffline(meta.id);
  assert.equal((await tt.listTtOffline()).length, 0);
});

test("downloadTtOffline (manual): tries the fallback CDN source when the first source fails", async () => {
  const calls = resetMock({
    gateFetch: (_url, body) => {
      if (body.url === "https://cdn.test/play.mp4") return new Response("nope", { status: 502 });
      return new Response(bigBlob(), { status: 200 });
    },
  });
  const meta = await tt.downloadTtOffline(
    tt.ttOfflineSourceFromUrl({ id: "7412345678901234568", pageUrl: "https://www.tiktok.com/@u/video/7412345678901234568" }),
  );
  assert.deepEqual(
    calls.relayUrls.map((c) => c.target),
    ["https://cdn.test/play.mp4", "https://cdn.test/sd.mp4"],
  );
  assert.equal(meta.id, "7412345678901234568");
  assert.equal(meta.size, 20000);
});

test("downloadTtOffline (manual): rejects honestly (nothing stored) when every leg fails", async () => {
  resetMock({
    direct: () => {
      throw new Error("resolver down");
    },
  });
  await assert.rejects(
    () =>
      tt.downloadTtOffline(
        tt.ttOfflineSourceFromUrl({ id: "7412345678901234569", pageUrl: "https://www.tiktok.com/@u/video/7412345678901234569" }),
      ),
  );
  assert.equal((await tt.listTtOffline()).length, 0);
});

/* ------------------------------------------------------------------ */
/* B. UrlPlayer integration + gate contract (source-level)            */
/* ------------------------------------------------------------------ */

const src = read("src/apps/TikTokApp.tsx");
const urlStart = src.indexOf("function UrlPlayer()");
const urlEnd = src.indexOf("/* App shell: feed / URL player tabs", urlStart);
assert.ok(urlStart > 0 && urlEnd > urlStart, "UrlPlayer function found");
const urlPlayer = src.slice(urlStart, urlEnd);

const saveStart = urlPlayer.indexOf("const saveOffline = async");
const saveEnd = urlPlayer.indexOf("const playSavedOffline", saveStart);
assert.ok(saveStart > 0 && saveEnd > saveStart, "saveOffline handler found");
const saveFn = urlPlayer.slice(saveStart, saveEnd);

test("UrlPlayer: manual offline save uses the existing offline library and URL resolution", () => {
  assert.ok(src.includes("extractTtUrl,") && src.includes("ttOfflineSourceFromUrl,"), "imports helpers from lib/ttOffline");
  assert.ok(urlPlayer.includes("extractTtUrl(rawUrl)"), "play() shares URL extraction");
  assert.ok(saveFn.includes("extractTtUrl(rawUrl)"), "saveOffline() extracts the pasted URL");
  assert.ok(saveFn.includes("videoIdFromUrl(pasted) ? pasted : await resolveShortUrl(pasted)"), "short share links resolved");
  assert.ok(saveFn.includes("fetchOEmbed(url)"), "oEmbed supplies title/cover/author");
  assert.ok(saveFn.includes("ttOfflineSourceFromUrl({") && /pageUrl:\s*url/.test(saveFn), "manual source carries the page URL");
  assert.ok(saveFn.includes("await downloadTtOffline("), "reuses the existing download ladder");
  assert.ok(saveFn.includes("t(\"オフライン保存できませんでした。通信環境や動画のURLをご確認のうえ再試行してください。\")"), "honest failure message");
  assert.ok(saveFn.includes("if (!online)"), "offline save refuses while offline with a message");
  assert.ok(urlPlayer.includes("listTtOffline()"), "offline list loaded from IndexedDB");
  assert.ok(urlPlayer.includes("getTtOfflineBlob(meta.id)"), "offline playback reads the stored blob");
  assert.ok(urlPlayer.includes("URL.createObjectURL(blob)") && urlPlayer.includes("URL.revokeObjectURL"), "blob URL playback + revoke");
  assert.ok(urlPlayer.includes("deleteTtOffline(id)"), "offline list items can be deleted");
});

test("UrlPlayer: manual acquisition is counted against the daily 30 cap (not weakened)", () => {
  const iCheck = saveFn.indexOf('canWatch("tiktok")');
  const iDownload = saveFn.indexOf("await downloadTtOffline(");
  const iRecord = saveFn.indexOf('recordWatch("tiktok")');
  const iMark = saveFn.indexOf("ttMarkCountedToday(id)");
  assert.ok(iCheck > 0 && iDownload > 0 && iRecord > 0 && iMark > 0, "gate calls present");
  assert.ok(iCheck < iDownload, "cap checked BEFORE the download starts");
  assert.ok(iDownload < iRecord && iRecord < iMark, "charged only after the download succeeded (recordWatch then ttMarkCountedToday)");
  assert.ok(saveFn.includes("const alreadyCounted = ttCountedToday(id);"), "same counted-today set as the feed / URL playback");
  assert.ok(saveFn.includes('if (!isProNow() && !alreadyCounted && !canWatch("tiktok"))'), "Pro and already-counted videos are free; others need a free slot");
  assert.ok(saveFn.includes("if (!isProNow() && !alreadyCounted) {"), "charging block skips Pro / already-counted");
  const iSaved = saveFn.indexOf("offlineList.some((m) => m.id === id)");
  assert.ok(iSaved > 0 && iSaved < iDownload, "an already saved video is not downloaded again");
  // On cap: unlock panel instead of downloading.
  assert.ok(saveFn.includes("setSaveCapBlocked(true)"));
  assert.ok(urlPlayer.includes("{saveCapBlocked && (") && urlPlayer.includes("<RxUnlockPanel />"));
});

test("gate itself is unchanged: RX_CAPS tiktok 30/day, feed and URL cap blocks intact", () => {
  const rx = read("src/lib/rx.ts");
  assert.ok(rx.includes("export const RX_CAPS = { youtube: 10, tiktok: 30 } as const;"));
  assert.ok(rx.includes("if (isRxNow()) return true;"));
  assert.ok(rx.includes("return watchCountToday(app) < RX_CAPS[app];"));
  assert.ok(rx.includes("export function recordWatch(app: WatchApp): void"));
  // feed counting / URL playback counting still present verbatim
  assert.ok(src.includes("if (!isProNow() && !ttCountedToday(v.video_id)) {"));
  assert.ok(src.includes("if (!canWatch(\"tiktok\")) {\n        setTtCapBlocked(true);"));
  assert.ok(src.includes("if (!canWatch(\"tiktok\")) {\n          setCapBlocked(true);"));
});

test("offline playback UI: list, play overlay, offline notice, 390px-friendly grid", () => {
  assert.ok(urlPlayer.includes('t("オフライン保存した動画")'), "offline library heading");
  assert.ok(urlPlayer.includes('t("オフライン保存")') && urlPlayer.includes('t("保存中…")'), "save button states");
  assert.ok(urlPlayer.includes('t("まだオフライン保存した動画はありません。URLを貼って「オフライン保存」を押すと、通信がなくても再生できます。")'));
  assert.ok(urlPlayer.includes('t("オフラインです。保存済みの動画は再生できます。")'));
  assert.ok(urlPlayer.includes('t("オフライン保存しました。通信がなくても再生できます。")'));
  assert.ok(urlPlayer.includes('t("オフライン再生")'));
  assert.ok(/<video\s+src=\{offlinePlay\.url\}/.test(urlPlayer), "saved video plays from the blob URL");
  assert.ok(urlPlayer.includes('phone ? "grid-cols-2" : "grid-cols-3"'), "2-column grid on phone width");
});

test("i18n: every new TikTok offline string has en/zh/ar/it/ru entries", () => {
  const dict = read("src/apps/i18n/TikTokApp.ts");
  const keys = [
    "オフライン保存",
    "保存中…",
    "オフライン再生",
    "オフライン保存した動画",
    "オフラインです。保存済みの動画は再生できます。",
    "オフラインのため取得できません。通信が回復してから保存してください。",
    "この動画はすでにオフライン保存済みです。",
    "オフライン保存しました。通信がなくても再生できます。",
    "オフライン保存できませんでした（{e.message}）。",
    "オフライン保存できませんでした。通信環境や動画のURLをご確認のうえ再試行してください。",
    "保存した動画を読み込めませんでした。",
    "「オフライン保存」を押すと動画を端末に保存し、通信がなくても再生できます（無料プランでは取得も1日の視聴枠に数えます）。",
    "まだオフライン保存した動画はありません。URLを貼って「オフライン保存」を押すと、通信がなくても再生できます。",
  ];
  for (const k of keys) {
    const at = dict.indexOf(`"${k}": {`);
    assert.ok(at >= 0, `dictionary entry for ${k}`);
    const end = dict.indexOf("\n },", at);
    const entry = dict.slice(at, end > 0 ? end : at + 2000);
    for (const lang of ["en", "zh", "ar", "it", "ru"]) {
      assert.ok(entry.includes(`"${lang}":`), `${k} has ${lang}`);
    }
  }
});

test("lib/ttOffline: manual fallback CDN leg exists in the download ladder", () => {
  const off = read("src/lib/ttOffline.ts");
  assert.ok(off.includes("if (!media.fallback) throw e;"));
  assert.ok(off.includes("blob = await fetchViaRelay(media.fallback);"));
});
