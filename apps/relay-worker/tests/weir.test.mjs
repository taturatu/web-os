// Unit tests for the 2026-12-31 Weir gateway (/weir) relay helpers in
// apps/relay-worker/src/index.js:
//   - weirPlanRequest: action/query/limit/cursor/sort validation and
//     server-side limit clamping (credit guard).
//   - weirSlimUsers / weirSlimPosts: slimming to the client contract.
//   - weirMapError: 402 quota vs 429 capacity (free_capacity etc.),
//     auth, bad request, upstream mapping. No buy prompt leaks out.
//
// Run with:  node --test apps/relay-worker/tests/weir.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  weirMapError,
  weirPlanRequest,
  weirSlimPosts,
  weirSlimUsers,
} from "../src/index.js";

test("weirPlanRequest: validates actions and clamps limits", () => {
  const u = weirPlanRequest({ action: "searchUsers", query: "  nasa  " });
  assert.equal(u.ok, true);
  assert.equal(u.url, "https://api.weirapp.io/v1/x/users/search");
  assert.deepEqual(u.payload, { query: "nasa", limit: 10 });

  const u2 = weirPlanRequest({ action: "searchUsers", query: "a", limit: 999, cursor: "cur1" });
  assert.equal(u2.ok, true);
  assert.deepEqual(u2.payload, { query: "a", limit: 20, cursor: "cur1" });

  const u3 = weirPlanRequest({ action: "searchUsers", query: "a", limit: 0 });
  assert.equal(u3.payload.limit, 1);

  const p = weirPlanRequest({ action: "searchPosts", query: "猫", limit: 5 });
  assert.equal(p.ok, true);
  assert.equal(p.url, "https://api.weirapp.io/v1/x/search");
  assert.deepEqual(p.payload, { query: "猫", limit: 5, sort: "latest" });

  const p2 = weirPlanRequest({ action: "searchPosts", query: "猫", sort: "top", limit: 50 });
  assert.equal(p2.payload.sort, "top");
  assert.equal(p2.payload.limit, 20);

  // contract violations
  assert.equal(weirPlanRequest(null).ok, false);
  assert.equal(weirPlanRequest({ action: "searchUsers", query: "" }).ok, false);
  assert.equal(weirPlanRequest({ action: "searchUsers", query: "x".repeat(101) }).ok, false);
  assert.equal(weirPlanRequest({ action: "searchPosts", query: "x".repeat(501) }).ok, false);
  assert.equal(weirPlanRequest({ action: "searchPosts", query: "ok", cursor: "c".repeat(4097) }).payload.cursor, undefined);
  assert.equal(weirPlanRequest({ action: "deleteEverything" }).ok, false);
  // full-width / other action names are not accepted
  assert.equal(weirPlanRequest({ action: "searchposts", query: "x" }).ok, false);
});

test("weirSlimUsers: slims accounts and drops garbage", () => {
  const slim = weirSlimUsers({
    data: [
      {
        id: "21436960",
        username: "esa",
        name: "European Space Agency",
        description: "Elevating the future of Europe through space.",
        url: "https://x.com/esa",
        profileImageUrl: "https://pbs.twimg.com/a.jpg",
        profileBannerUrl: null,
        location: "Europe",
        verified: true,
        followersCount: 1899991,
        followingCount: 12,
        statusesCount: 100,
        likeCount: 5,
        createdAt: "2009-02-20T21:38:25.000Z",
        pinnedPostIds: [],
        protected: false,
        secretInternalField: "should not pass through",
      },
      { id: "1", username: "", name: "no handle" },
      null,
    ],
    meta: { requestId: "req_1", nextCursor: "next123" },
  });
  assert.equal(slim.users.length, 1);
  assert.deepEqual(slim.users[0], {
    id: "21436960",
    username: "esa",
    name: "European Space Agency",
    description: "Elevating the future of Europe through space.",
    profileImageUrl: "https://pbs.twimg.com/a.jpg",
    verified: true,
    protected: false,
    location: "Europe",
    followersCount: 1899991,
    followingCount: 12,
    statusesCount: 100,
  });
  assert.equal(slim.nextCursor, "next123");
  assert.equal(weirSlimUsers({ data: [], meta: {} }).nextCursor, null);
  assert.equal(weirSlimUsers({ nope: true }), null);
});

test("weirSlimPosts: slims posts to the tweet contract", () => {
  const slim = weirSlimPosts({
    data: [
      {
        id: "1234567890123456789",
        text: "hello world",
        url: "https://x.com/nasa/status/1234567890123456789",
        lang: "en",
        createdAt: "2026-12-30T00:00:00.000Z",
        conversationId: "123",
        inReplyToId: null,
        author: {
          id: "9",
          username: "nasa",
          name: "NASA",
          verified: true,
          followersCount: 1000,
          profileImageUrl: "https://pbs.twimg.com/n.jpg",
        },
        likeCount: 10,
        retweetCount: 3,
        replyCount: 2,
        viewCount: 5000,
        quoteCount: 1,
        bookmarkCount: 4,
        media: [
          { id: "m1", type: "photo", url: "https://pbs.twimg.com/media/1.jpg", previewImageUrl: null, durationMs: null, streamUrl: null },
          { id: "m2", type: "animated_gif", url: "https://video.twimg.com/1.mp4", previewImageUrl: "https://pbs.twimg.com/2.jpg", durationMs: 1000, streamUrl: null },
          { id: "m3", type: "video", url: null, previewImageUrl: "https://pbs.twimg.com/3.jpg", durationMs: 2000, streamUrl: null },
        ],
        poll: null,
        entities: { hashtags: ["space", 5], mentions: ["esa"], urls: ["https://nasa.gov"] },
        article: null,
      },
      { id: "", text: "no id", author: { username: "x" } },
    ],
    meta: { nextCursor: null },
  });
  assert.equal(slim.tweets.length, 1);
  const t = slim.tweets[0];
  assert.equal(t.id, "1234567890123456789");
  assert.equal(t.author.username, "nasa");
  assert.equal(t.author.verified, true);
  assert.equal(t.media.length, 3);
  assert.deepEqual(t.media[0], { type: "photo", url: "https://pbs.twimg.com/media/1.jpg", poster: "" });
  assert.deepEqual(t.media[1], { type: "gif", url: "https://video.twimg.com/1.mp4", poster: "https://pbs.twimg.com/2.jpg" });
  assert.deepEqual(t.media[2], { type: "video", url: "https://pbs.twimg.com/3.jpg", poster: "https://pbs.twimg.com/3.jpg" });
  assert.deepEqual(t.entities, { hashtags: ["space"], mentions: ["esa"], urls: ["https://nasa.gov"] });
  assert.equal(t.viewCount, 5000);
  assert.equal(t.inReplyToId, null);
  assert.equal(slim.nextCursor, null);
  // url is built when upstream omits it
  const built = weirSlimPosts({ data: [{ id: "42", text: "x", author: { username: "a" } }] });
  assert.equal(built.tweets[0].url, "https://x.com/a/status/42");
  assert.equal(weirSlimPosts({ data: "nope" }), null);
});

test("weirMapError: 402 quota (no retry, renew date) vs 429 capacity", () => {
  const quota = weirMapError(402, {
    error: {
      code: "quota_exceeded",
      message: "This account is out of credits ... $10 buys 60,000 credits: https://weirapp.io/buy",
      retryable: false,
      details: {
        reason: "insufficient_credits",
        available: 0,
        buyUrl: "https://weirapp.io/buy",
        smallestPack: { priceUsd: 10, credits: 60000 },
        freeCreditsRenewAt: "2027-01-01T00:00:00.000Z",
      },
    },
  });
  assert.equal(quota.status, 402);
  assert.deepEqual(quota.body, {
    error: "weir_quota",
    reason: "insufficient_credits",
    renewAt: "2027-01-01T00:00:00.000Z",
  });
  // no buy prompt / no upstream message in the client body
  assert.equal(JSON.stringify(quota.body).includes("buy"), false);

  const cap = weirMapError(
    429,
    { error: { code: "rate_limit_exceeded", details: { reason: "free_capacity", retryAfterSeconds: 180 } } },
    "180",
  );
  assert.equal(cap.status, 429);
  assert.deepEqual(cap.body, { error: "weir_capacity", reason: "free_capacity", retryAfter: 180 });

  const capHdr = weirMapError(429, { error: { details: { reason: "free_account_share" } } }, "47");
  assert.equal(capHdr.body.retryAfter, 47);
  assert.equal(capHdr.body.reason, "free_account_share");

  // absurd retry values are capped
  const capHuge = weirMapError(429, { error: { details: { retryAfterSeconds: 999999 } } }, null);
  assert.equal(capHuge.body.retryAfter, 3600);

  // credits_held is also a 429 with a short retry
  const held = weirMapError(429, { error: { details: { reason: "credits_held", retryAfterSeconds: 3 } } }, null);
  assert.equal(held.body.reason, "credits_held");
  assert.equal(held.body.retryAfter, 3);
});

test("weirMapError: auth, bad request, upstream", () => {
  assert.deepEqual(weirMapError(401, {}), { status: 502, body: { error: "weir_auth" } });
  assert.deepEqual(weirMapError(403, {}), { status: 502, body: { error: "weir_auth" } });
  assert.deepEqual(weirMapError(400, {}), { status: 400, body: { error: "weir_bad_request" } });
  assert.deepEqual(weirMapError(404, {}), { status: 404, body: { error: "weir_not_found" } });
  assert.deepEqual(weirMapError(503, {}), { status: 502, body: { error: "weir_upstream", status: 503 } });
  assert.deepEqual(weirMapError(504, null), { status: 502, body: { error: "weir_upstream", status: 504 } });
  assert.deepEqual(weirMapError(500, undefined), { status: 502, body: { error: "weir_upstream", status: 500 } });
});

/* ---- route-level tests for handleWeirRoute (gate stubbed) ---- */
import { handleWeirRoute } from "../src/index.js";

const cors = { "Access-Control-Allow-Origin": "https://web-os-8z3.pages.dev" };

function weirReq(body, opts = {}) {
  return new Request("https://relay.example/weir", {
    method: opts.method ?? "POST",
    headers: { "content-type": "application/json", Origin: "https://web-os-8z3.pages.dev" },
    body: opts.method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("handleWeirRoute: method, origin and gate checks", async () => {
  const env = { WEIR_API_KEY: "weir_live_test" };
  const okGate = async () => true;
  const r405 = await handleWeirRoute(weirReq({}, { method: "GET" }), env, cors, true, okGate);
  assert.equal(r405.status, 405);
  const r403 = await handleWeirRoute(weirReq({ action: "searchUsers", query: "nasa" }), env, cors, false, okGate);
  assert.equal(r403.status, 403);
  const r401 = await handleWeirRoute(weirReq({ action: "searchUsers", query: "nasa" }), env, cors, true, async () => false);
  assert.equal(r401.status, 401);
  // bad JSON / bad action
  const rBad = await handleWeirRoute(weirReq("{oops"), env, cors, true, okGate);
  assert.equal(rBad.status, 400);
  const rAct = await handleWeirRoute(weirReq({ action: "nope", query: "x" }), env, cors, true, okGate);
  assert.equal(rAct.status, 400);
  assert.equal((await rAct.json()).error, "weir_bad_action");
  // no key configured -> 503, upstream never called
  let called = 0;
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => { called++; throw new Error("must not call"); };
  try {
    const r503 = await handleWeirRoute(weirReq({ action: "searchUsers", query: "nasa" }), {}, cors, true, okGate);
    assert.equal(r503.status, 503);
    assert.equal((await r503.json()).error, "weir_not_configured");
    assert.equal(called, 0);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("handleWeirRoute: account search success sends key only server-side", async () => {
  const env = { WEIR_API_KEY: "weir_live_test_secret" };
  const seen = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        data: [{ id: "1", username: "esa", name: "European Space Agency", description: "space", verified: true, followersCount: 5 }],
        meta: { requestId: "r1", nextCursor: null },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  try {
    const res = await handleWeirRoute(
      weirReq({ action: "searchUsers", query: "  esa  ", limit: 500 }),
      env, cors, true, async () => true,
    );
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(text.includes("weir_live_test_secret"), false);
    const j = JSON.parse(text);
    assert.equal(j.users.length, 1);
    assert.equal(j.users[0].username, "esa");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, "https://api.weirapp.io/v1/x/users/search");
    assert.equal(seen[0].init.headers.Authorization, "Bearer weir_live_test_secret");
    const sent = JSON.parse(seen[0].init.body);
    assert.deepEqual(sent, { query: "esa", limit: 20 });
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("handleWeirRoute: upstream 402 quota and 429 free-tier capacity map cleanly", async () => {
  const env = { WEIR_API_KEY: "weir_live_test" };
  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "quota_exceeded",
            message: "This account is out of credits ... $10 buys 60,000 credits: https://weirapp.io/buy",
            retryable: false,
            details: { reason: "insufficient_credits", buyUrl: "https://weirapp.io/buy", freeCreditsRenewAt: "2027-01-01T00:00:00.000Z" },
          },
          meta: { requestId: "rq" },
        }),
        { status: 402 },
      );
    const r402 = await handleWeirRoute(weirReq({ action: "searchPosts", query: "猫" }), env, cors, true, async () => true);
    assert.equal(r402.status, 402);
    const body402 = await r402.text();
    assert.equal(body402.includes("buy"), false);
    assert.equal(body402.includes("weir_live_test"), false);
    assert.deepEqual(JSON.parse(body402), {
      error: "weir_quota",
      reason: "insufficient_credits",
      renewAt: "2027-01-01T00:00:00.000Z",
    });

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          error: { code: "rate_limit_exceeded", message: "X is busy", retryable: true, details: { reason: "free_capacity", retryAfterSeconds: 120 } },
          meta: { requestId: "rq2" },
        }),
        { status: 429, headers: { "Retry-After": "120" } },
      );
    const r429 = await handleWeirRoute(weirReq({ action: "searchPosts", query: "猫" }), env, cors, true, async () => true);
    assert.equal(r429.status, 429);
    assert.equal(r429.headers.get("retry-after"), "120");
    assert.deepEqual(await r429.json(), { error: "weir_capacity", reason: "free_capacity", retryAfter: 120 });
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("handleWeirRoute: cached answers are served without calling upstream", async () => {
  const env = { WEIR_API_KEY: "weir_live_test" };
  const prevFetch = globalThis.fetch;
  const prevCaches = globalThis.caches;
  let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw new Error("must not call"); };
  globalThis.caches = {
    default: {
      async match() {
        return new Response(JSON.stringify({ users: [], nextCursor: null }), {
          headers: { "content-type": "application/json" },
        });
      },
      async put() {},
    },
  };
  try {
    const res = await handleWeirRoute(weirReq({ action: "searchUsers", query: "cached" }), env, cors, true, async () => true);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-weir-cache"), "hit");
    assert.deepEqual(await res.json(), { users: [], nextCursor: null });
    assert.equal(fetched, 0);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevCaches === undefined) delete globalThis.caches;
    else globalThis.caches = prevCaches;
  }
});
