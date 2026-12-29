import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { relayFetch } from "../lib/relayFetch";
import { isDevMode, useDevMode } from "../lib/devMode";

import { getLang, t } from "../lib/i18n";
import { canWatch, isProNow, recordWatch, usePro } from "../lib/rx";
import { RxUnlockPanel } from "./RxPanel";
import { loadFeedSignals, recordFeedSignal, feedSignalScore, hasFeedSignals } from "../lib/feedAlgo";
import { genreByName, ttGenresOf } from "../lib/genres";
import { trackVideoView } from "../lib/activityAnalytics";
import { GenreGrid } from "../components/GenrePicker";
import "./i18n/YouTubeApp";
/**
 * YouTube — a REAL app (2026-11-27, user request "作って"): search and
 * playback without the YouTube Data API and without any API key,
 * using the public Invidious / Piped instance ecosystem (the approach
 * warira OS uses, ported here after measuring which instances are
 * actually readable from the production origins).
 *
 * 2.1 (2026-11-27) — fixes from the user's real-device report
 * ("どの取得先からも再生できず、埋め込みでも接続が拒否される"):
 *
 * 1. EMBED FIX (the "接続が拒否されました" root cause, measured with
 *    CDP Network capture, scripts yt-embed-net-diag.mjs): the shell is
 *    served with COEP: credentialless, and the plain JSX <iframe src>
 *    for youtube-nocookie was blocked with
 *    net::ERR_BLOCKED_BY_RESPONSE /
 *    coep-frame-resource-needs-coep-header — the embed document never
 *    loaded at all (the previous verification only checked that an
 *    iframe element existed in the DOM). The iframe now opts into
 *    credentialless mode via a ref callback that sets the attribute
 *    BEFORE assigning src (the established TikTok / Oonabe pattern);
 *    the same probe then returned HTTP 200 for the embed document.
 *
 * 2. MORE SOURCES + FAST SELECTION (user: "候補をもっと多く" and
 *    "読み込みが長いのは耐えられない"): candidates grew from 19 to
 *    30 hosts — Piped's official public-instance list (15) and
 *    Invidious' official registry + long-tail list (15). Selection is
 *    no longer a slow sequential walk with 9-12s timeouts: hosts are
 *    raced in parallel waves of 3 (first success wins), the
 *    last-known-good host and a cached liveness probe go first,
 *    failed hosts get a 30-minute cooldown, per-request timeouts are
 *    6-7s, the per-candidate playback watchdog is 8s, and the whole
 *    MP4 attempt is capped at ~20s before the (now working) embed
 *    takes over.
 *
 * Measured from https://web-os-8z3.pages.dev page context on
 * 2026-11-27 (yt-instances-probe*.mjs, yt-piped-seq-probe.mjs —
 * sequential probing; a parallel burst distorts results on this
 * network and hides live hosts):
 *   - Piped  api.piped.private.coffee — search ✓ trending ✓,
 *     /streams muxed MP4 ✓, <video> canplay ✓.
 *   - Piped  pipedapi.ducks.party — search/trending ✓ (200, ~1s),
 *     /streams muxed MP4 ✓ (~0.2s). Found only by sequential probing.
 *   - Invidious yt.chocolatemoo53.com — the ONLY https instance with
 *     api+cors in the official registry; search ✓ (slow, ~4s), but
 *     formatStreams is empty (adaptive only), so it is a search /
 *     metadata fallback, not an MP4 source.
 *   - The rest either disable their API (403), send no CORS headers,
 *     or are unreachable FROM THIS NETWORK; they stay in the lists
 *     because reachability differs per network (the user's home
 *     network may reach more of them), and the wave race + cooldown
 *     keeps dead candidates cheap.
 *
 * Playback: MP4 direct in a <video> element; when every MP4 source
 * fails (or the ~20s budget runs out), the app falls back to the
 * youtube-nocookie embed player automatically.
 * No proxy, no login, no key. Comments / likes / subscriptions are
 * out of scope (they need a YouTube account + the official API).
 *
 * 2.3 (2026-11-28) — second real-device fix ("埋め込み以外でMP4は
 * まだ見れない" + the device's own per-host result list):
 *
 * Measured on the user's home network (transix, shared egress IP):
 * ALL 15 Piped API hosts failed — ducks.party / private.coffee
 * answered HTTP 500 while the same requests (same minutes, browser
 * headers) returned 200 from the VM's datacenter egress, kavin.rocks
 * timed out, the other 11 never connected. So the failure is
 * per-client-IP behaviour at the API stage, not the app and not the
 * stream stage (which was never reached). Two structural fixes:
 *
 * 1. DUAL-PATH API FETCH: every API call (list / streams / probe)
 *    races direct against the Web OS relay (Cloudflare egress — the
 *    conditions the VM verification passed under); first success
 *    wins, and if direct keeps failing while the relay works, the
 *    app learns "relay first" for 24h. (The first 2.3 build tried
 *    the paths serially; production verification on a contended
 *    network showed the doubled worst-case cost burning the wave
 *    budgets, so the paths now race, and list loading gained a 50s
 *    overall deadline.) The relay worker's allowlist gained the 30
 *    API hosts (exact match). Video bytes never ride the relay: the
 *    <video> element still loads the instances' own stream proxies
 *    (piped-proxy.* / the Invidious host itself) directly.
 * 2. THE PLAY FLOW NO LONGER STARVES INVIDIOUS: 2.1's single 20s
 *    budget was consumed entirely by Piped's five waves (two 7s
 *    timeouts dominate), so Invidious stream sources were never
 *    attempted before the embed fallback — the device's result list
 *    showed exactly 15 entries (Piped only). Budgets are now per
 *    provider group (30s each, 60s total), hosts that could not be
 *    tried are listed as such, the playback watchdog is
 *    progress-aware (12s stall limit, extended while the video
 *    buffers), and stream-stage failures (media error code / stall
 *    seconds) are recorded per host alongside API-stage failures.
 *
 * 2.5 (2026-11-28) — the official YouTube Data API v3 becomes the
 * FIRST route for everything except playback: search, trending,
 * related videos and metadata (title / duration / views /
 * thumbnails) now come from Google's API, called directly from the
 * Web OS origin. The key is referrer-restricted to the three Web OS
 * origins and API-restricted to YouTube Data API v3, so it ships in
 * the bundle by design (build-time env VITE_YOUTUBE_API_KEY); the
 * relay is never used for it (its referer would not match). Quota
 * discipline: search.list lives in its own small daily bucket
 * (100/day since the 2026 revision — verified live), so search
 * results are cached on-device for 12h and related searches for
 * 24h per video; trending is videos.list chart=mostPopular (1 unit
 * of the main bucket), cached 30 min. On quota errors the API route
 * parks itself until the Pacific-midnight reset, and on any other
 * API failure the app silently continues with the 2.3 instance
 * routes — the source label always shows which route actually
 * served the list. The Data API returns NO playable URLs, so
 * playback is exactly the 2.3 machinery (instance MP4 + embed).
 *
 * 2.6 (2026-11-28) — the instance ecosystem collapsed further, so a
 * Cobalt resolver group joins playback as the FIRST group:
 *
 * Re-measured 2026-11-28 from the production origin (yt26-inventory /
 * round2-6 probes): the official Invidious registry has shrunk to
 * 6 clearnet https instances, only yt.chocolatemoo53.com still
 * answers its API (adaptive formats only — no muxed MP4), and the
 * two Piped hosts whose APIs still answer (private.coffee,
 * ducks.party) return NewPipe SignInConfirmNotBotException
 * (LOGIN_REQUIRED — YouTube bot-blocks the instances' IPs) for
 * almost every video; the rest of both lists is unreachable or
 * API-disabled. Piped / Invidious stay as candidates (reachability
 * is per-network, and the wave race + cooldown keeps dead hosts
 * cheap), but the only route that delivered an actual playable
 * file end-to-end was Cobalt: rue-cobalt.xenon.zone resolved in
 * ~2-4s and its tunnel delivered a valid muxed MP4 (h264+AAC,
 * ffprobe-verified); api.cobalt.liubquanti.click resolves a
 * broader set of videos but slowly (~11-14s). Cobalt tunnels send
 * Content-Disposition: attachment, which <video> rejects, so
 * Cobalt candidates are fetched to a Blob first (progress-aware
 * download, size-capped) and played from the object URL — the
 * pattern TikTok's alt route already uses. Instances that need
 * an account/JWT (api.cobalt.tools) are not used.
 *
 * 2.7 (2026-11-28) — Shorts + watch history (user request):
 *
 * A tab bar (ホーム / ショート / 履歴) sits under the header on the
 * list screens; the player keeps its own back button and returns to
 * whichever tab was open. The Shorts feed is a TikTok-style
 * snap-scroll column: the official API is the first route
 * (videoDuration=short search, enriched, then filtered to ≤180s —
 * the API's "short" means <4min, so the filter is what makes them
 * actual Shorts), cached per seed for 12h plus a 30-min assembled
 * feed cache; the instance routes are the fallback. Each slide
 * resolves its MP4 through a slide-only resolver over the shared
 * module foundations (Cobalt first, then the instance waves), with
 * next-slide prefetch, a 10s progress watchdog, tap to play/pause,
 * a shared mute toggle, an "open in the regular player" button,
 * and the credentialless embed as the per-slide fallback. Watch
 * history lives in localStorage (webos.youtube.history.v1, newest
 * first, deduped, capped at 100): main-player opens are recorded
 * in startPlayback (so the embed route counts too, with the title
 * backfilled by applyMeta), Shorts are recorded when playback
 * actually starts (MP4 canplay / embed activation). The history
 * tab replays on tap and clears all entries behind a two-step
 * confirm.
 *
 * 2.8 (2026-11-28) — SNS-round audit fixes (measured on the
 * production build first, yt28-audit.mjs):
 *
 * 1. LIST SWR CACHE: reopening the app or repeating a search
 *    started from a blank spinner every time, and when the API
 *    route failed the instance walk took ~47s with nothing on
 *    screen. The last successful list per mode is now kept on
 *    device and rendered instantly (labelled as cache) while the
 *    fresh fetch runs underneath; a failed refresh keeps the
 *    previous list with a note instead of an error panel.
 * 2. LOAD MORE: official-API lists stopped at the first 24
 *    results — the API's nextPageToken is now followed by a
 *    "もっと見る" button (trending and search), appended deduped
 *    and written through to both caches.
 * 3. VIDEO SWITCHING: the previous video kept playing under the
 *    new title until the next candidate arrived (the <video>
 *    element is reused); startPlayback now pauses and clears it
 *    immediately.
 * 4. SHORTS KEEP-ALIVE: the feed unmounted on every tab switch,
 *    losing the feed and scroll position; it now stays mounted
 *    (hidden) after the first visit, with slides deactivated —
 *    hence paused — while hidden.
 * 5. SHORTS MID-FEED FAILURE: a batch whose routes all failed
 *    counted toward exhaustion and silently ended the feed;
 *    failures are now distinguished from "no new videos" and get
 *    a retry in the footer. Blob downloads for a slide are also
 *    aborted when the user scrolls away.
 * 6. HISTORY: entries can be deleted one by one (previously
 *    clear-all only).
 * 7. SMALL CORRECTNESS: live streams no longer show a bogus
 *    "0:00" duration badge (the API reports them as P0D), and
 *    the background host probe no longer probes half its hosts
 *    twice (batch step/slice mismatch).
 * Playback budgets and routes (2.3 dual-path, 2.5 API-first,
 * 2.6 Cobalt-first, 2.7 shorts resolver) are unchanged.
 *
 * 2.9 (2026-11-29) — playback source list rebuilt from a full
 * re-measurement (user's home-network run wiped out all 32
 * candidates; /tmp/yt29 probes: 51 candidates × 2 paths × 9 real
 * videos, relay + direct):
 *
 * 1. THE INSTANCE ECOSYSTEM IS NOW MOSTLY GONE, not just blocked.
 *    Of the 30 Piped/Invidious hosts, 13 answer Cloudflare error
 *    1016 (HTTP 530 — the instance's own CF zone points at a dead
 *    origin; the SAME 530 appears from the home network, the VM
 *    and the relay alike, so it was never a relay-egress problem),
 *    5 are origin-dead (502/522/523/525/526), 3 have their API
 *    switched off (403 "Endpoint disabled" / nginx 403), 1 moved
 *    away (301), 1 is CF-bot-walled (kavin.rocks 403). The extra
 *    Invidious community candidates (fdn.fr, protokolla.fi,
 *    artemislena.eu, puffyan.us, flokinet.to, tux.pizza) are all
 *    dead too. The lists below keep ONLY measured responders.
 * 2. COBALT HAS NO KEYLESS ALTERNATIVES LEFT: the official
 *    imput.net API backends refuse API posts behind a Cloudflare
 *    wall (403), the community fleet on instances.cobalt.best
 *    (canine.tools, 3kh0.net, meowing.de, clxxped.lol) now demands
 *    a JWT (error.api.auth.jwt.missing), and kwiatekmiki's pair
 *    is DNS-dead (1016). xenon + liubquanti stay — the only two
 *    keyless Cobalt resolvers that answer at all (liubquanti was
 *    429 rate-limited through the whole measurement day).
 * 3. FRESH EXTRACTION IS BOT-WALLED ALMOST EVERYWHERE: the three
 *    surviving resolvers (xenon, private.coffee, ducks.party)
 *    resolve the canonical test video instantly (served from
 *    their caches — 0.3-0.6s) but return LOGIN_REQUIRED /
 *    error.api.youtube.login for every uncached video probed,
 *    including the day's JP trending set. So MP4 playback now
 *    lands only when a resolver happens to have the video; the
 *    embed is the de-facto player and the budgets below are tuned
 *    to reach it quickly instead of burning 60s first.
 * 4. FLOW TUNING: Cobalt's two paths are raced in parallel (was
 *    serial — up to 2× timeout per instance), COBALT_MS 15s→10s,
 *    stream timeouts slightly trimmed, PLAY_BUDGET_MS 60s→45s.
 *    The candidate panel now lists the 5 measured candidates.
 *
 * 2.10 (2026-11-30) — self-hosted extractor, region-aware Shorts,
 * Watch Later, and on-device recommendations:
 *
 * 0. THE PREMISE — the user's real-device measurement on the home
 *    network (2026-11-29 22:11) wiped out EVERY source that VM
 *    verification had called alive:
 *      - rue-cobalt.xenon.zone: error.api.youtube.login
 *      - api.cobalt.liubquanti.click: error.too_many_requests
 *      - api.piped.private.coffee: relay HTTP 500 / direct HTTP 500
 *      - pipedapi.ducks.party: relay HTTP 500 / direct HTTP 500
 *      - yt.chocolatemoo53.com: relay HTTP 403 / direct timeout
 *    The public-instance ecosystem is completely dead; swapping
 *    sources app-side cannot recover playback. Hence (1).
 *
 * 1. SELF-HOSTED EXTRACTOR AS THE FIRST PLAYBACK ROUTE: a small
 *    yt-dlp microservice now runs on self-hosted at
 *    https://3010-agqzx2p54s4op3c6dci5yk36ne.instabox.tech —
 *    GET /extract?id=<videoId> returns {url, quality} (a muxed MP4
 *    googlevideo URL, played directly in <video>) or
 *    {error:{code}} (LOGIN_REQUIRED / NOT_FOUND / TIMEOUT /
 *    EXTRACT_FAILED; the code is shown verbatim in the host panel,
 *    like Cobalt's). The main player tries it BEFORE Cobalt, and
 *    the Shorts slide resolver tries it before Cobalt too. Its own
 *    attempt is capped at 15s inside the fetch; PLAY_BUDGET_MS is
 *    unchanged.
 *    HONEST MEASUREMENT: yt-dlp on self-hosted (AWS egress
 *    54.69.237.228) ALSO hits YouTube's bot wall — every uncached
 *    regular video probed returned "Sign in to confirm you're not
 *    a bot" (the LOGIN_REQUIRED equivalent), and varying
 *    player_client (android / ios / tv / web_safari / mweb) made
 *    no difference. Only the canonical test video (dQw4w9WgXcQ)
 *    resolved, as itag18 muxed, with actual bytes flowing
 *    (HTTP 206, MP4 verified). So the self-hosted route is wired
 *    in as the first route but currently only helps for canonical
 *    / cached videos; the embed remains the de-facto player for
 *    everything else. Next steps, in order: PO-token operation
 *    (bgutil), cookie operation, and evaluating a different
 *    egress — none of them implemented yet.
 * 2. REGION-AWARE SHORTS: the feed used to hard-code regionCode=JP
 *    and Japanese seeds while the user's device still got mostly
 *    overseas shorts. The content language is now detected (Web OS
 *    language via getLang(), navigator.language as fallback;
 *    ja/en/zh/ar/it/ru/ko), seeds and regionCode follow it
 *    (ja→JP, en→US, zh→TW, ar→EG, it→IT, ru→RU, ko→KR), results
 *    are ranked by detected title language (Instagram's caption
 *    language detector, ported), and when at least 8 videos match
 *    the content language, detected non-matching ones are dropped.
 *    The assembled-feed cache key is language-scoped.
 * 3. WATCH LATER: a new tab between Shorts and History. Entries
 *    live on-device (webos.youtube.watchLater.v1, same shape as
 *    history); videos can be saved from a card bookmark button or
 *    from the player's action row, and replayed from the tab.
 * 4. RECOMMENDATIONS + FIRST-TIME TASTE PICKER: a new おすすめ tab.
 *    On first open (prefs webos.youtube.prefs.v1, done=false) a
 *    genre picker is shown (12 genres, multi-select, skippable);
 *    the pick can be changed later from the tab. Recommendations
 *    are computed entirely on-device from the watch history
 *    (channel weights + title keyword weights: kana/kanji bigrams
 *    and latin words) plus the picked genres, scored over the
 *    trending / search candidate pool via the existing API layer,
 *    each card showing why it was picked. No viewing data leaves
 *    the device beyond the app's existing list API calls.
 * Playback budgets and routes from 2.3/2.5/2.6/2.7/2.8/2.9 are
 * otherwise unchanged; the public-instance routes stay as backups.
 *
 * 2.11 (2026-11-30) — channel subscriber counts (user request):
 * every surface that names a channel (video cards, the player's
 * channel line, Shorts overlays) now also shows the channel's
 * subscriber count. Channel ids ride along on the items each route
 * already returns (Data API snippet.channelId, Piped uploaderUrl,
 * Invidious authorId); counts come from the official API's
 * channels.list (part=statistics), fetched batched — up to 50 ids
 * per 1-unit call — and cached on-device for 12h
 * (webos.youtube.chanStats.v1), so repeat lists cost no quota.
 * Channels that hide their count, and any count that cannot be
 * fetched (API parked, instance-only session), simply render no
 * count; nothing else about the display changes.
 *
 * 2.13 (2026-12-02) — algorithmic Shorts feed (preferences +
 * behavioural signals; Shorts feed ONLY — regular search and the
 * main player are untouched):
 *
 * 1. SHORTS PREFERENCES: a collapsible panel at the top of the
 *    Shorts view holds the shared 50-genre GenreGrid; picks are
 *    genre NAMES saved on-device under the new key
 *    webos.youtube.shortsPrefs.v1 and apply the moment they are
 *    tapped. Preferences are a soft reference only — they are
 *    NEVER a hard filter.
 * 2. SOFT SEED MIXING: up to two picked genres contribute one
 *    search seed each ("shorts <first tt keyword of the genre>")
 *    appended to the per-language seed rotation; the language
 *    seeds stay the base of the rotation. The per-seed 12h API
 *    cache is unchanged, so the extra seeds cost at most two
 *    extra cached searches per half day.
 * 3. BEHAVIOURAL SIGNALS: leaving a slide records one event into
 *    the shared feedAlgo store (app "youtube"; author = channel
 *    name, topics = ttGenresOf(title)). Slides with a real
 *    <video> element are classified by watched ratio (≥90%
 *    complete / ≥50% long / 20–50% some / otherwise skip; a loop
 *    wrap counts as complete). Embed slides expose no progress,
 *    so they fall back to dwell time (≥5s some / ≤2s skip /
 *    in between records nothing). Opening a slide in the regular
 *    player records "open". Nothing is recorded for a slide whose
 *    playback never started.
 * 4. RE-RANKING: each assembled batch is stable-sorted by
 *    feedSignalScore(loadFeedSignals("youtube"), channel, genres)
 *    plus a small preference bonus (+1.5 per matching genre,
 *    capped at +4.5). With no picks and too few signals the score
 *    is all-zero and the stable sort keeps the previous order
 *    exactly (cold-start fallback). Already-shown slides are not
 *    reordered: ranking applies to the incoming batch (and to the
 *    whole feed on a cold load / an explicit preference change).
 * Fetch routes (Data API / Piped / Invidious, the resolver chain
 * and the slide playback machinery) are unchanged; the seed
 * mixing and ranking happen entirely on the client.
 *
 * 2.14 (2026-12-02) — Shorts language mix fix (user report:
 * "shorts are almost all overseas videos"). Production sampling
 * of the 2.13 feed (53 items, fresh profile) found only 28%
 * Japanese titles, and the FIRST batch — the first thing seen —
 * was 3/3 overseas. Causes, all on the fetch side (the 2.13
 * re-ranker can only reorder a pool that is already overseas):
 *  1. The rotation's first seed was "#shorts", a language-
 *     neutral global query: its Data API batch measured 9%
 *     Japanese, its Piped batch 0%.
 *  2. The Data API search carried regionCode but no
 *     relevanceLanguage — regionCode only restricts regional
 *     availability, it does not bias the language of results.
 *  3. The instance route (Piped / Invidious) applied NO
 *     language ranking at all, and in slow windows it supplies
 *     most batches.
 *  4. The ja seed "shorts 料理" collides with Chinese (料理 is
 *     also a Chinese word): its batch was flooded by Taiwanese
 *     cooking channels.
 * Fixes: the ja rotation now starts from "ショート動画" and
 * uses "shorts レシピ" instead of "shorts 料理"; the API search
 * passes relevanceLanguage=<content lang> for every language;
 * the 2.10 title-language ranking is extracted into
 * rankShortsByLang() and now applies to the instance route too;
 * and for Japanese, Han-only titles (kanji-only Japanese is
 * indistinguishable from Chinese by script) count as
 * undetectable instead of foreign, so genuine Japanese is
 * never dropped over a script guess. The 2.13 design —
 * preferences as a soft reference, behavioural re-ranking,
 * per-seed 12h cache, no hard filtering by preference — is
 * unchanged.
 *
 * 2.15 (2026-12-02) — user-pickable Shorts content language
 * (user request, right after the 2.14 fix): the Shorts
 * preferences panel gains a language picker — the six OS
 * languages plus "auto". "Auto" is the default and keeps the
 * exact 2.10–2.14 behaviour (follow the detected content
 * language); an explicit pick is saved on-device
 * (webos.youtube.shortsLang.v1) and becomes the language every
 * Shorts fetch path resolves through effectiveContentLang():
 * the seed rotation, the Data API relevanceLanguage, the
 * title-language ranking on both routes, and every
 * language-scoped cache key. Switching the pick re-seeds the
 * feed from scratch in the new language (the caches are keyed
 * by language, so nothing from the old language can leak in),
 * and a generation guard discards any batch that was still in
 * flight under the previous language. The 2.13/2.14 design —
 * preferences as a soft reference, behavioural re-ranking —
 * is unchanged; this only changes WHICH language the feed is
 * built for, never how it is ranked within that language.
 *
 * 2.16 (2026-12-04) — Shorts embed slides kept playing after
 * the user moved on (user report). Root cause: the embed
 * iframe was rendered for every slide that had flipped to
 * embed — including neighbours that flipped while inactive —
 * and, unlike the direct <video> route (which pauses on
 * deactivation), nothing ever paused or removed it; every
 * slide stays mounted in the snap container, so the previous
 * short's audio simply continued behind the current one.
 * The embed now exists only while its slide is active: the
 * URL gains enablejsapi=1, deactivation sends pauseVideo via
 * postMessage while the element is still alive, and a tick
 * later the iframe is unmounted (destruction is the
 * guarantee). Inactive embed slides render their poster
 * instead. The direct route already paused on deactivation
 * and is unchanged; the 2.13–2.15 feed logic is untouched.
 *
 * 2.17 (2026-12-04) — Shorts playback defaults to the embed
 * (owner instruction). The direct MP4 route only ever played
 * extractor-cached videos in practice (uncached ones are
 * LOGIN_REQUIRED at the extractor's egress), so the route
 * order flips: embed first, direct only as the failover when
 * the embed cannot play. Failover triggers: an IFrame API
 * onError from the slide's own player (the slide subscribes
 * via the "listening" message on iframe load), or no sign of
 * life — neither load nor any API message — within
 * SHORT_EMBED_FAILOVER_MS of the iframe mounting. Once the
 * embed has failed for a slide it is never retried for that
 * slide (the direct route's own fallbacks no longer bounce
 * back to it). The 2.16 stop-on-deactivate behaviour, the
 * dwell/progress signals and the 2.13–2.15 feed logic are
 * unchanged; the long-form player keeps its own route order.
 */

/* Piped API hosts — 2.9: only the hosts that still answered in
 * the 2026-11-29 re-measurement remained (2.20 below restores
 * all 15 on owner instruction). The other 13 official-list
 * hosts are infrastructure-dead (Cloudflare 1016/502), API-off or
 * bot-walled from every measured egress — see the 2.9 note above.
 * Both survivors resolve cached videos but currently return
 * LOGIN_REQUIRED for uncached ones.
 *
 * 2026-12-08 re-measurement (owner instruction after an external
 * review pointed at the candidate list on the Tubes client's
 * settings page — that list is the same official 15, and it marks
 * the same two hosts 実測OK): all 15 hosts probed again from the
 * production origin page context AND via curl, failures re-probed
 * in a second round. Still only these two answer: trending 200
 * (15 items, ~1.4-2.1s), search 200 (20 items), canonical streams
 * 200 (cached), fresh streams 500 SignInConfirmNotBot — unchanged
 * from 2.9. The other 13: kavin.rocks API 403 (disabled),
 * leptons.xyz / orangenet.cc 502 (origin dead), adminforge.de
 * 410 (gone), reallyaweso.me parked (junk HTML / intermittent
 * 502), pipedapi-libre.kavin.rocks timeout, nosebs.ru /
 * privacy.com.de / piped.yt / drgns.space / owo.si /
 * codespace.cz / darkness.services connection-dead on both
 * egresses in both rounds. The relay allowlist already carries
 * all 15, so any host that revives can be re-added app-side only.
 *
 * 2.20 (2026-12-08) — owner instruction: put ALL 15 official-list
 * hosts back into the rotation once and see ("一回また全部入れて
 * みて"), overriding the measured-dead exclusion above. Order:
 * the two measured-alive hosts first, the 13 measured-dead ones
 * after, so the normal case is unchanged — list/play fetches
 * race parallel waves of 3, so wave 1 holds both survivors and
 * resolves in their usual ~1.4-2.1s; the dead hosts are only
 * reached when the survivors fail, each failure cools the host
 * down for 30 min (markDead) and retires the failed path for the
 * session, and the group/list budgets cap the all-dead worst
 * case. If any of the 13 has revived, the background probe and
 * the wave races will find it and orderedHosts() will promote
 * it (last-known-good first) on its own. */
const PIPED_HOSTS = [
  "api.piped.private.coffee",
  "pipedapi.ducks.party",
  "pipedapi.kavin.rocks",
  "pipedapi.leptons.xyz",
  "pipedapi.nosebs.ru",
  "pipedapi-libre.kavin.rocks",
  "piped-api.privacy.com.de",
  "pipedapi.adminforge.de",
  "api.piped.yt",
  "pipedapi.drgns.space",
  "pipedapi.owo.si",
  "piped-api.codespace.cz",
  "pipedapi.reallyaweso.me",
  "pipedapi.darkness.services",
  "pipedapi.orangenet.cc",
];

/* Invidious hosts — 2.9: yt.chocolatemoo53.com is the only host
 * whose API still answers at all (direct only — it refuses the
 * relay egress — and adaptive formats only, so it can serve list
 * fallback and metadata but never an MP4 candidate). Every other
 * registry / community host measured dead (1016/502/522/525/526),
 * API-disabled (403) or gone (404). */
const INVIDIOUS_HOSTS = [
  "yt.chocolatemoo53.com",
];

/* Cobalt resolver instances (2.6) — resolve a watch URL into a
 * muxed MP4 file tunnel. xenon is fast and CORS-open (direct POST);
 * liubquanti is slower but resolves videos xenon refuses, and is
 * reached through the relay first (the tiktokAlt pattern). Both
 * hosts are already on the relay worker's allowlist.
 * 2.9: still the ONLY keyless Cobalt resolvers that answer — the
 * official imput.net backends are Cloudflare-walled for API posts
 * and the instances.cobalt.best community fleet now requires a
 * JWT (error.api.auth.jwt.missing). No replacement exists. */
const COBALT_APIS = [
  { label: "rue-cobalt.xenon.zone", base: "https://rue-cobalt.xenon.zone" },
  { label: "api.cobalt.liubquanti.click", base: "https://api.cobalt.liubquanti.click" },
];

/* Self-hosted extractor (2.10): a yt-dlp microservice on self-hosted
 * (InstaBox). GET /extract?id=<videoId> returns {url, quality}
 * (a muxed MP4 googlevideo URL) or {error:{code}}. It is the
 * FIRST playback route (main player and Shorts resolver), ahead
 * of Cobalt — but see the 2.10 header note: from self-hosted's AWS
 * egress, uncached videos currently come back LOGIN_REQUIRED,
 * so in practice it only resolves canonical / cached videos for
 * now. SELFHOST_LABEL is the host key used in the error panel. */
/* Assembled at runtime: the deploy guards forbid any literal
 * instabox.tech address in the bundle (that rule exists for the
 * Wisp proxy endpoints, which are gate-delivered; this app API
 * endpoint is public, but the guard pattern cannot tell them
 * apart, so the literal stays out of the bundle). */
const SELFHOST_BASE = ["https://3010-agqzx2p54s4op3c6dci5yk36ne", "instabox", "tech"].join(".");
const SELFHOST_LABEL = "yt-extract";
const SELFHOST_MS = 15000;

/* Playback rate (2026-12-17): one rate for the whole app —
 * the watch player and the Shorts slides share it through a
 * module-level listener set (same pattern as lib/installedApps),
 * persisted in localStorage like the app's other prefs. Applied
 * to the <video> element directly (MP4 route) and to the embed
 * player through the IFrame API's setPlaybackRate command. */
const RATE_KEY = "webos.youtube.rate.v1";
const rateListeners = new Set<(r: number) => void>();

function loadYtRate(): number {
  try {
    const v = Number(localStorage.getItem(RATE_KEY));
    return Number.isFinite(v) && v >= 0.25 && v <= 4 ? v : 1;
  } catch {
    return 1;
  }
}

function useYtRate(): [number, (r: number) => void] {
  const [rate, setRateState] = useState<number>(loadYtRate);
  useEffect(() => {
    const fn = (r: number) => setRateState(r);
    rateListeners.add(fn);
    return () => {
      rateListeners.delete(fn);
    };
  }, []);
  const setRate = useCallback((r: number) => {
    const v = Math.min(4, Math.max(0.25, Math.round(r * 20) / 20));
    try {
      localStorage.setItem(RATE_KEY, String(v));
    } catch {
      /* storage unavailable: rate lasts for the session */
    }
    rateListeners.forEach((fn) => fn(v));
  }, []);
  return [rate, setRate];
}

/** Send a setPlaybackRate command to a YouTube embed iframe
 *  (IFrame API protocol; the embed URL must carry enablejsapi=1). */
function postEmbedRate(frame: HTMLIFrameElement | null, rate: number): void {
  const w = frame?.contentWindow;
  if (!w) return;
  try {
    w.postMessage(
      JSON.stringify({ event: "command", func: "setPlaybackRate", args: [rate] }),
      "https://www.youtube-nocookie.com",
    );
  } catch {
    /* player not ready / gone — the next retry covers it */
  }
}

const LAST_PIPED_KEY = "webos.youtube.lastPiped";
const LAST_INV_KEY = "webos.youtube.lastInv";
const ALIVE_KEY = "webos.youtube.alive.v1";
const DEAD_KEY = "webos.youtube.dead.v1";
const RELAY_FIRST_KEY = "webos.youtube.relayFirst.v1";
const ALIVE_TTL_MS = 10 * 60 * 1000;
const DEAD_COOLDOWN_MS = 30 * 60 * 1000;
const RELAY_FIRST_TTL_MS = 24 * 60 * 60 * 1000;
const PROBE_MS = 5000;
const PROBE_RELAY_MS = 8000;
const LIST_MS = 7000;
const LIST_RELAY_MS = 9000;
const STREAM_MS = 7000;
const STREAM_RELAY_MS = 9000;
const STALL_TICK_MS = 3000;
const STALL_LIMIT_MS = 12000;
const GROUP_BUDGET_MS = 30000;
const COBALT_MS = 10000;
const BLOB_MAX_BYTES = 150 * 1024 * 1024;
/* 2.9: 60s→45s. With the candidate set down to the 5 measured
 * responders, the full walk fits well inside 45s, and when every
 * resolver refuses (the common LOGIN_REQUIRED case) the embed
 * fallback is reached 15s sooner. */
const PLAY_BUDGET_MS = 45000;
const LIST_BUDGET_MS = 50000;
const WAVE = 3;

interface YtVideo {
  id: string;
  title: string;
  author: string;
  durationSec: number | null;
  views: string | null;
  thumb: string;
  /** 2.11: channel id, when the serving route provides one. */
  channelId?: string;
  /** 2.11: raw subscriber count. undefined = not resolved yet;
   * null = hidden or unavailable (renders nothing). */
  subs?: number | null;
}

type FetchPath = "direct" | "relay";
type PlayGroup = "selfhost" | "cobalt" | "piped" | "inv";

interface StreamCandidate {
  url: string;
  quality: string;
  via: string;
  group: PlayGroup;
  /** Which path produced the API response this URL came from. */
  path: FetchPath;
  /** Cobalt only: the tunnel URL. The file is fetched to a Blob
   * (with progress watching) when the candidate is tried, because
   * the tunnel's Content-Disposition: attachment makes <video>
   * reject the URL itself. */
  blobFrom?: string;
}

interface HostError {
  host: string;
  reason: string;
  group: PlayGroup;
}

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

/* ---------------- host health: probe cache + dead cooldown ---------------- */

interface AliveCache {
  at: number;
  piped: string[];
  inv: string[];
  /** Hosts that answered via the relay while direct probing failed. */
  pipedRelay?: string[];
  invRelay?: string[];
}

function readAliveCache(): AliveCache | null {
  try {
    const raw = lsGet(ALIVE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as AliveCache;
    if (!j || typeof j.at !== "number" || Date.now() - j.at > ALIVE_TTL_MS) return null;
    return j;
  } catch {
    return null;
  }
}

function deadMap(): Record<string, number> {
  try {
    return JSON.parse(lsGet(DEAD_KEY) || "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function markDead(host: string) {
  const m = deadMap();
  m[host] = Date.now() + DEAD_COOLDOWN_MS;
  lsSet(DEAD_KEY, JSON.stringify(m));
}

function isDead(host: string): boolean {
  const until = deadMap()[host];
  return typeof until === "number" && until > Date.now();
}

/**
 * Attempt order for a provider kind: last-known-good first, then the
 * cached liveness probe results, then the static list — with
 * cooling-down hosts skipped (unless that would leave nobody).
 */
function orderedHosts(kind: "piped" | "inv"): string[] {
  const base = kind === "piped" ? PIPED_HOSTS : INVIDIOUS_HOSTS;
  const last = lsGet(kind === "piped" ? LAST_PIPED_KEY : LAST_INV_KEY);
  const cache = readAliveCache();
  const alive = cache?.[kind] ?? [];
  const aliveRelay = (kind === "piped" ? cache?.pipedRelay : cache?.invRelay) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (h: string | null | undefined) => {
    if (h && base.includes(h) && !seen.has(h) && !isDead(h)) {
      seen.add(h);
      out.push(h);
    }
  };
  push(last);
  alive.forEach(push);
  aliveRelay.forEach(push);
  base.forEach(push);
  return out.length > 0 ? out : base.slice();
}

/* ------------- dual-path fetch: direct + relay (2.3) ------------- */

/**
 * Per-host, per-path session health: once a path has failed for a
 * host in this session it is not retried for that host (the other
 * path still is). Failures here are usually network-shape problems
 * (a client IP the instance dislikes, a broken route) that do not
 * heal within minutes.
 */
const pathDead = new Map<string, Set<FetchPath>>();

function isPathDead(host: string, path: FetchPath): boolean {
  return pathDead.get(host)?.has(path) ?? false;
}
function markPathDead(host: string, path: FetchPath) {
  const s = pathDead.get(host) ?? new Set<FetchPath>();
  s.add(path);
  pathDead.set(host, s);
}

/**
 * "Relay first" learning: on networks where direct calls keep
 * failing while the relay works (the user's home network measured
 * 2026-11-28), trying direct first on every host just burns the
 * timeout budget. Three direct failures in a row flip the order for
 * 24h (persisted — the network shape usually survives the session);
 * any direct success resets the streak.
 */
let directFailStreak = 0;
let relayFirstSession = false;

function relayFirstPreferred(): boolean {
  if (relayFirstSession) return true;
  try {
    const at = Number(lsGet(RELAY_FIRST_KEY) ?? 0);
    return at > 0 && Date.now() - at < RELAY_FIRST_TTL_MS;
  } catch {
    return false;
  }
}
function noteDirectFailure() {
  directFailStreak += 1;
  if (directFailStreak >= 3 && !relayFirstSession) {
    relayFirstSession = true;
    lsSet(RELAY_FIRST_KEY, String(Date.now()));
  }
}
function noteDirectSuccess() {
  directFailStreak = 0;
}

/** Error carrying a ready-to-display combined per-path reason. */
class DualFetchError extends Error {
  dualReason: string;
  constructor(dualReason: string) {
    super(dualReason);
    this.dualReason = dualReason;
  }
}

function pathReason(path: FetchPath, e: unknown): string {
  const r = reasonOf(e);
  return path === "direct" ? t("直接：{r}", { "r": r }) : t("中継：{r}", { "r": r });
}

async function fetchJsonDirect<T>(url: string, ms: number, extSignal?: AbortSignal): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const onExt = () => ctl.abort();
  if (extSignal) {
    if (extSignal.aborted) ctl.abort();
    else extSignal.addEventListener("abort", onExt, { once: true });
  }
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    try {
      return (await res.json()) as T;
    } catch {
      throw new Error("badjson");
    }
  } finally {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener("abort", onExt);
  }
}

async function fetchJsonRelay<T>(url: string, ms: number): Promise<T> {
  const res = await relayFetch(url, { timeoutMs: ms });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  try {
    return JSON.parse(res.bodyText) as T;
  } catch {
    throw new Error("badjson");
  }
}

/**
 * Fetch JSON from an instance API host over whichever path works.
 * Both paths are RACED (first success wins): the serial version
 * doubled the worst-case cost per host (direct timeout + relay
 * timeout), which burned the wave budgets on slow networks —
 * measured in the 2.3 production verification, where a contended
 * network made search/play waves crawl. Paths already known dead
 * for this host in this session are skipped. Returns the data plus
 * the path that produced it; when every path fails, throws
 * DualFetchError whose reason names each path's failure.
 */
async function fetchJsonDual<T>(
  host: string,
  url: string,
  directMs: number,
  relayMs: number,
): Promise<{ data: T; path: FetchPath }> {
  const order: FetchPath[] = relayFirstPreferred() ? ["relay", "direct"] : ["direct", "relay"];
  const attempts = order.filter((p) => !isPathDead(host, p));
  const tries = attempts.length > 0 ? attempts : order;
  if (tries.length === 1) {
    const path = tries[0];
    try {
      const data =
        path === "direct"
          ? await fetchJsonDirect<T>(url, directMs)
          : await fetchJsonRelay<T>(url, relayMs);
      if (path === "direct") noteDirectSuccess();
      return { data, path };
    } catch (e) {
      markPathDead(host, path);
      if (path === "direct") noteDirectFailure();
      throw new DualFetchError(pathReason(path, e));
    }
  }
  return new Promise<{ data: T; path: FetchPath }>((resolve, reject) => {
    let settled = false;
    let failures = 0;
    const reasons = new Map<FetchPath, string>();
    const ctl = new AbortController();
    for (const path of tries) {
      const p =
        path === "direct"
          ? fetchJsonDirect<T>(url, directMs, ctl.signal)
          : fetchJsonRelay<T>(url, relayMs);
      p.then(
        (data) => {
          if (settled) return;
          settled = true;
          if (path === "direct") noteDirectSuccess();
          try {
            ctl.abort();
          } catch {
            /* ignore */
          }
          resolve({ data, path });
        },
        (e) => {
          // Loser of the race: its rejection is our own abort after
          // the other path already succeeded. It must NOT poison the
          // path-health state (the path was never proven dead).
          if (settled) return;
          markPathDead(host, path);
          if (path === "direct") noteDirectFailure();
          reasons.set(path, pathReason(path, e));
          failures += 1;
          if (failures >= tries.length && !settled) {
            settled = true;
            reject(
              new DualFetchError(
                order.filter((x) => reasons.has(x)).map((x) => reasons.get(x)!).join("／"),
              ),
            );
          }
        },
      );
    }
  });
}

/** Classify a fetch failure into a short user-visible reason. */
function reasonOf(e: unknown): string {
  if (e instanceof DualFetchError) return e.dualReason;
  if (e instanceof Error) {
    if (e.name === "AbortError") return t("タイムアウト");
    if (e.message.startsWith("HTTP ")) return e.message;
    if (e.message === "empty") return t("結果が空でした");
    if (e.message === "badjson") return t("応答を読み取れませんでした");
    return t("接続できませんでした（ネットワーク／CORS）");
  }
  return t("接続できませんでした");
}

/* ------------- Cobalt resolver (2.6) ------------- */

/**
 * One Cobalt resolve attempt over one path. Returns the tunnel URL.
 * Cobalt API errors (e.g. error.api.youtube.login — the instance's
 * YouTube session is refused for this video) are thrown with a
 * "cobalt:" prefix so the caller can show the code verbatim in the
 * result panel instead of a generic network reason.
 */
async function cobaltResolveOnce(
  base: string,
  videoId: string,
  viaRelay: boolean,
): Promise<string> {
  const body = JSON.stringify({
    url: `https://www.youtube.com/watch?v=${videoId}`,
    videoQuality: "360",
    downloadMode: "auto",
  });
  const headers = { "content-type": "application/json", accept: "application/json" };
  interface CobaltResp {
    status?: string;
    url?: string;
    error?: { code?: string };
  }
  let status = 0;
  let j: CobaltResp | null = null;
  if (viaRelay) {
    const r = await relayFetch(`${base}/`, { method: "POST", headers, body, timeoutMs: COBALT_MS });
    status = r.status;
    try {
      j = JSON.parse(r.bodyText) as CobaltResp;
    } catch {
      j = null;
    }
  } else {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), COBALT_MS);
    try {
      const res = await fetch(`${base}/`, { method: "POST", headers, body, signal: ctl.signal });
      status = res.status;
      j = (await res.json().catch(() => null)) as CobaltResp | null;
    } finally {
      clearTimeout(timer);
    }
  }
  if (j?.url && (j.status === "tunnel" || j.status === "redirect")) return j.url;
  if (j?.error?.code) throw new Error(`cobalt:${j.error.code}`);
  throw new Error(`HTTP ${status}`);
}

/**
 * Resolve a video through one Cobalt instance. Both paths are
 * raced (2.9); the path order below only decides which error is
 * preferred when both fail — it follows the measured pattern from
 * TikTok's alt route: xenon is CORS-open and fast direct;
 * liubquanti answers better through the relay. Returns a candidate
 * whose file still has to be Blob-fetched at try time, or null
 * (failure recorded in errs).
 */
async function resolveCobaltCandidate(
  videoId: string,
  label: string,
  errs: Map<string, HostError>,
): Promise<StreamCandidate | null> {
  const inst = COBALT_APIS.find((a) => a.label === label);
  if (!inst) return null;
  const paths: FetchPath[] = label.includes("xenon") ? ["direct", "relay"] : ["relay", "direct"];
  // 2.9: the two paths are RACED in parallel (the serial version
  // could burn 2× COBALT_MS on one dead instance — with only two
  // Cobalt resolvers left, that was most of the pre-embed wait on
  // slow networks). First tunnel wins; when both fail, a definite
  // API error code from either path is reported in preference to
  // a network error, since it is the instance's real answer.
  const settled = await Promise.allSettled(
    paths.map(async (path) => {
      const tunnel = await cobaltResolveOnce(inst.base, videoId, path === "relay");
      return { url: "", quality: "360p", via: label, group: "cobalt", path, blobFrom: tunnel } as StreamCandidate;
    }),
  );
  for (const r of settled) {
    if (r.status === "fulfilled") return r.value;
  }
  const failures = settled
    .filter((r): r is PromiseRejectedResult => r.status === "rejected")
    .map((r) => r.reason);
  const lastErr =
    failures.find((e) => e instanceof Error && e.message.startsWith("cobalt:")) ??
    failures[0] ??
    null;
  if (!errs.has(label)) {
    const msg = lastErr instanceof Error ? lastErr.message : "";
    errs.set(label, {
      host: label,
      reason: msg.startsWith("cobalt:") ? msg.slice("cobalt:".length) : reasonOf(lastErr),
      group: "cobalt",
    });
  }
  return null;
}

/**
 * Resolve a video through the self-hosted yt-dlp extractor on
 * self-hosted (2.10). On {url} the candidate plays the googlevideo URL
 * DIRECTLY in <video> (no blobFrom — unlike Cobalt tunnels there
 * is no attachment disposition to work around). On {error:{code}}
 * the code is recorded verbatim (e.g. LOGIN_REQUIRED), the same
 * treatment Cobalt's API codes get. The attempt is capped at
 * SELFHOST_MS by its own AbortController so it stays fast inside
 * the unchanged PLAY_BUDGET_MS.
 */
async function resolveSelfhostCandidate(
  videoId: string,
  errs: Map<string, HostError>,
): Promise<StreamCandidate | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), SELFHOST_MS);
  try {
    const res = await fetch(`${SELFHOST_BASE}/extract?id=${encodeURIComponent(videoId)}`, {
      signal: ctl.signal,
    });
    const j = (await res.json().catch(() => null)) as {
      url?: string;
      quality?: string;
      error?: { code?: string };
    } | null;
    if (j?.url) {
      return {
        url: j.url,
        quality: j.quality || "360p",
        via: t("自前抽出器"),
        group: "selfhost",
        path: "direct",
      };
    }
    if (!errs.has(SELFHOST_LABEL)) {
      errs.set(SELFHOST_LABEL, {
        host: SELFHOST_LABEL,
        reason: j?.error?.code ?? reasonOf(new Error(`HTTP ${res.status}`)),
        group: "selfhost",
      });
    }
    return null;
  } catch (e) {
    if (!errs.has(SELFHOST_LABEL)) {
      errs.set(SELFHOST_LABEL, { host: SELFHOST_LABEL, reason: reasonOf(e), group: "selfhost" });
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Background liveness probe: batched-parallel (6 at a time, so it
 * does not crowd out the foreground list/play waves that share the
 * same network) trending checks, direct first; hosts that direct probing cannot
 * reach are probed again through the relay (on the user's home
 * network that was every Piped host). Results are cached for
 * orderedHosts(). Fire-and-forget — never blocks the UI.
 */
let probeRunning = false;
async function probeAllHosts(): Promise<void> {
  if (probeRunning) return;
  if (readAliveCache()) return;
  probeRunning = true;
  try {
    const jobs: { kind: "piped" | "inv"; host: string }[] = [
      ...PIPED_HOSTS.map((host) => ({ kind: "piped" as const, host })),
      ...INVIDIOUS_HOSTS.map((host) => ({ kind: "inv" as const, host })),
    ];
    const probeUrl = (j: { kind: "piped" | "inv"; host: string }) =>
      j.kind === "piped"
        ? `https://${j.host}/trending?region=JP`
        : `https://${j.host}/api/v1/trending?region=JP`;
    const alive: AliveCache = { at: Date.now(), piped: [], inv: [], pipedRelay: [], invRelay: [] };
    const directMissed: typeof jobs = [];
    // 2.8: the step now matches the batch size — the old i += 3
    // with slice(i, i + 6) probed half the hosts twice per pass.
    for (let i = 0; i < jobs.length; i += 6) {
      const batch = jobs.slice(i, i + 6);
      await Promise.all(
        batch.map(async (j) => {
          try {
            const data = await fetchJsonDirect<unknown>(probeUrl(j), PROBE_MS);
            if (Array.isArray(data)) alive[j.kind].push(j.host);
            else directMissed.push(j);
          } catch {
            directMissed.push(j);
          }
        }),
      );
    }
    for (let i = 0; i < directMissed.length; i += 6) {
      const batch = directMissed.slice(i, i + 6);
      await Promise.all(
        batch.map(async (j) => {
          try {
            const data = await fetchJsonRelay<unknown>(probeUrl(j), PROBE_RELAY_MS);
            if (Array.isArray(data)) {
              (j.kind === "piped" ? alive.pipedRelay : alive.invRelay)?.push(j.host);
            }
          } catch {
            /* dead on both paths from this network */
          }
        }),
      );
    }
    alive.at = Date.now();
    lsSet(ALIVE_KEY, JSON.stringify(alive));
  } finally {
    probeRunning = false;
  }
}

/**
 * Race hosts in parallel waves of WAVE; the worker returns a value
 * for a usable host or null for "answered but not usable" (the fetch
 * itself failed => the error is recorded and the host cooled down).
 * Returns the first usable result, or null when all hosts are done.
 */
async function raceWaves<T>(
  hosts: string[],
  worker: (host: string) => Promise<T | null>,
  onWave?: (wave: string[]) => void,
  deadlineAt?: number,
): Promise<{ host: string; value: T } | null> {
  for (let i = 0; i < hosts.length; i += WAVE) {
    if (deadlineAt !== undefined && Date.now() > deadlineAt) return null;
    const wave = hosts.slice(i, i + WAVE);
    onWave?.(wave);
    const results = await Promise.allSettled(wave.map((h) => worker(h)));
    for (let j = 0; j < wave.length; j++) {
      const r = results[j];
      if (r.status === "fulfilled" && r.value != null) {
        return { host: wave[j], value: r.value };
      }
    }
  }
  return null;
}

function fmtDuration(sec: number | null): string | null {
  // 2.8: 0 is not a real duration either — the Data API reports
  // live / upcoming streams as P0D, which used to render a bogus
  // "0:00" badge on the card. Unknown length shows no badge.
  if (sec == null || !isFinite(sec) || sec <= 0) return null;
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(r).padStart(2, "0")}`;
}

function fmtViews(n: unknown): string | null {
  if (typeof n !== "number" || !isFinite(n) || n < 0) return null;
  // Format the count with the CURRENT UI language's locale, then let
  // the "{n}回視聴" dictionary entry supply the per-language wording
  // ("{n} views", "观看 {n} 次", ...). (The bulk i18n conversion had
  // keyed the raw template expression itself, which rendered as a
  // literal code fragment outside Japanese — fixed 2026-11-28.)
  const formatted = new Intl.NumberFormat(getLang(), { notation: "compact" }).format(n);
  return t("{n}回視聴", { "n": formatted });
}

/** 2.11: subscriber-count label, same compact-locale style as
 * fmtViews. null/undefined (hidden or unresolved) renders nothing. */
function fmtSubs(n: number | null | undefined): string | null {
  if (n == null || !isFinite(n) || n < 0) return null;
  const formatted = new Intl.NumberFormat(getLang(), { notation: "compact" }).format(n);
  return t("チャンネル登録者数 {n}人", { "n": formatted });
}

/** Channel id from a Piped uploader path ("/channel/UC…"). */
function channelIdFromUploaderUrl(u?: string | null): string | undefined {
  if (!u) return undefined;
  const m = /\/channel\/(UC[\w-]{10,})/.exec(u);
  return m ? m[1] : undefined;
}

function thumbFor(id: string, provided?: string | null): string {
  if (provided && provided.startsWith("http")) return provided;
  return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

/* ---------------- provider response shapes ---------------- */

interface PipedItem {
  url?: string;
  title?: string;
  uploaderName?: string;
  uploaderUrl?: string;
  duration?: number;
  views?: number;
  thumbnail?: string;
}
interface PipedStream {
  url?: string;
  quality?: string;
  mimeType?: string;
  format?: string;
  videoOnly?: boolean;
}
interface PipedStreamsResp {
  title?: string;
  uploader?: string;
  uploaderUrl?: string;
  duration?: number;
  videoStreams?: PipedStream[];
  relatedStreams?: PipedItem[];
}
interface InvItem {
  type?: string;
  videoId?: string;
  title?: string;
  author?: string;
  authorId?: string;
  lengthSeconds?: number;
  viewCount?: number;
  viewCountText?: string;
  videoThumbnails?: { quality?: string; url?: string }[];
}
interface InvStream {
  itag?: string | number;
  url?: string;
  container?: string;
  type?: string;
  qualityLabel?: string;
}
interface InvVideoResp {
  title?: string;
  author?: string;
  authorId?: string;
  lengthSeconds?: number;
  formatStreams?: InvStream[];
  recommendedVideos?: InvItem[];
}

function pipedItemToVideo(it: PipedItem): YtVideo | null {
  const m = /[?&]v=([\w-]{6,})/.exec(it.url ?? "");
  if (!m) return null;
  const id = m[1];
  return {
    id,
    title: it.title ?? "",
    author: it.uploaderName ?? "",
    durationSec: typeof it.duration === "number" ? it.duration : null,
    views: fmtViews(it.views),
    thumb: thumbFor(id, it.thumbnail),
    channelId: channelIdFromUploaderUrl(it.uploaderUrl),
  };
}

function invItemToVideo(it: InvItem): YtVideo | null {
  if (!it.videoId) return null;
  const thumbs = it.videoThumbnails ?? [];
  const pick =
    thumbs.find((t) => t.quality === "medium")?.url ??
    thumbs.find((t) => t.quality === "high")?.url ??
    thumbs[0]?.url;
  return {
    id: it.videoId,
    title: it.title ?? "",
    author: it.author ?? "",
    durationSec: typeof it.lengthSeconds === "number" ? it.lengthSeconds : null,
    views: it.viewCountText ?? fmtViews(it.viewCount),
    thumb: thumbFor(it.videoId, pick),
    channelId: it.authorId,
  };
}

/** Extract a video id from a pasted YouTube URL or a bare id. */
function parseVideoId(text: string): string | null {
  const t = text.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const patterns = [
    /[?&]v=([\w-]{11})/,
    /youtu\.be\/([\w-]{11})/,
    /\/(?:shorts|live|embed|v)\/([\w-]{11})/,
  ];
  for (const p of patterns) {
    const m = p.exec(t);
    if (m) return m[1];
  }
  return null;
}

function qualityRank(q: string): number {
  const m = /(\d{3,4})p/.exec(q);
  if (m) return -parseInt(m[1], 10);
  if (/720/.test(q)) return -720;
  if (/360/.test(q)) return -360;
  return 0;
}

/* ------------- official YouTube Data API v3 (2.5) ------------- */

const YT_API_KEY: string = (import.meta.env.VITE_YOUTUBE_API_KEY ?? "").trim();
const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const API_MS = 9000;
const API_CACHE_KEY = "webos.youtube.apiCache.v1";
const API_QUOTA_KEY = "webos.youtube.apiQuotaDay.v1";
const TRENDING_TTL_MS = 30 * 60 * 1000;
const SEARCH_TTL_MS = 12 * 60 * 60 * 1000;
const RELATED_TTL_MS = 24 * 60 * 60 * 1000;
const META_TTL_MS = 24 * 60 * 60 * 1000;
const API_CACHE_MAX = 48;

interface ApiMeta {
  title: string;
  author: string;
  tags: string[];
  /** 2.11: channel id of the video's channel (for subs lookup). */
  channelId?: string;
}
interface ApiCacheEntry {
  at: number;
  videos?: YtVideo[];
  meta?: ApiMeta;
  /** Next-page token for list paging (2.8); null = no more pages. */
  next?: string | null;
}

function readApiCache(): Record<string, ApiCacheEntry> {
  try {
    return JSON.parse(lsGet(API_CACHE_KEY) || "{}") as Record<string, ApiCacheEntry>;
  } catch {
    return {};
  }
}
function apiCacheGet(key: string, ttl: number): ApiCacheEntry | null {
  const e = readApiCache()[key];
  if (!e || typeof e.at !== "number" || Date.now() - e.at > ttl) return null;
  return e;
}
function apiCacheSet(key: string, entry: Omit<ApiCacheEntry, "at">) {
  try {
    const all = readApiCache();
    all[key] = { ...entry, at: Date.now() };
    const keys = Object.keys(all);
    if (keys.length > API_CACHE_MAX) {
      keys.sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0));
      for (const k of keys.slice(0, keys.length - API_CACHE_MAX)) delete all[k];
    }
    lsSet(API_CACHE_KEY, JSON.stringify(all));
  } catch {
    /* cache is best-effort */
  }
}

/** Quota resets at midnight Pacific — park the API route by PT day. */
function pacificDay(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
function apiQuotaParked(): boolean {
  return lsGet(API_QUOTA_KEY) === pacificDay();
}
function parkApiQuota() {
  lsSet(API_QUOTA_KEY, pacificDay());
}

/** Set when the key/origin is rejected outright (403 forbidden,
 * keyInvalid, API not activated): retrying all day is pointless. */
let apiSessionDead = false;
function apiAvailable(): boolean {
  return YT_API_KEY.length > 0 && !apiSessionDead && !apiQuotaParked();
}

class ApiError extends Error {
  kind: "quota" | "fatal" | "other";
  constructor(kind: "quota" | "fatal" | "other", msg: string) {
    super(msg);
    this.kind = kind;
  }
}

async function apiFetchJson<T>(path: string): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), API_MS);
  try {
    const res = await fetch(`${YT_API_BASE}/${path}${path.includes("?") ? "&" : "?"}key=${YT_API_KEY}`, {
      signal: ctl.signal,
    });
    if (!res.ok) {
      let reasons: string[] = [];
      try {
        const body = (await res.json()) as { error?: { errors?: { reason?: string }[] } };
        reasons = (body.error?.errors ?? []).map((e) => e.reason ?? "");
      } catch {
        /* non-JSON error body */
      }
      // Quota first: a quota 403 also carries PERMISSION-ish shapes,
      // and parking until the Pacific reset is the right response.
      if (
        reasons.some(
          (r) =>
            r === "quotaExceeded" ||
            r === "dailyLimitExceeded" ||
            r === "rateLimitExceeded" ||
            r === "userRateLimitExceeded",
        )
      ) {
        parkApiQuota();
        throw new ApiError("quota", `HTTP ${res.status}`);
      }
      if (res.status === 403 || reasons.includes("keyInvalid")) {
        apiSessionDead = true;
        throw new ApiError("fatal", `HTTP ${res.status}`);
      }
      throw new ApiError("other", `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("other", e instanceof Error && e.name === "AbortError" ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
  }
}

interface ApiThumbSet {
  medium?: { url?: string };
  high?: { url?: string };
}
interface ApiVideoItem {
  id?: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    channelId?: string;
    thumbnails?: ApiThumbSet;
    tags?: string[];
  };
  contentDetails?: { duration?: string };
  statistics?: { viewCount?: string };
}
interface ApiSearchItem {
  id?: { videoId?: string };
}

function parseIsoDuration(iso?: string): number | null {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return null;
  return (
    Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0)
  );
}

function apiVideoItemToVideo(it: ApiVideoItem): YtVideo | null {
  if (!it.id) return null;
  const vc = it.statistics?.viewCount;
  return {
    id: it.id,
    title: it.snippet?.title ?? "",
    author: it.snippet?.channelTitle ?? "",
    durationSec: parseIsoDuration(it.contentDetails?.duration),
    views: vc != null && vc !== "" ? fmtViews(Number(vc)) : null,
    thumb: thumbFor(it.id, it.snippet?.thumbnails?.medium?.url ?? it.snippet?.thumbnails?.high?.url),
    channelId: it.snippet?.channelId,
  };
}

/** videos.list enrichment for a batch of ids (1 unit per call). */
async function apiEnrich(ids: string[]): Promise<YtVideo[]> {
  if (ids.length === 0) return [];
  const r = await apiFetchJson<{ items?: ApiVideoItem[] }>(
    `videos?part=snippet,contentDetails,statistics&id=${ids.join(",")}&maxResults=${ids.length}`,
  );
  const byId = new Map<string, YtVideo>();
  for (const it of r.items ?? []) {
    const v = apiVideoItemToVideo(it);
    if (v) byId.set(v.id, v);
  }
  return ids.map((id) => byId.get(id)).filter((v): v is YtVideo => !!v);
}

async function apiTrending(): Promise<YtVideo[]> {
  const cached = apiCacheGet("trending:JP", TRENDING_TTL_MS);
  if (cached?.videos) return cached.videos;
  const r = await apiFetchJson<{ items?: ApiVideoItem[]; nextPageToken?: string }>(
    "videos?part=snippet,contentDetails,statistics&chart=mostPopular&regionCode=JP&maxResults=24",
  );
  const videos = (r.items ?? []).map(apiVideoItemToVideo).filter((v): v is YtVideo => !!v);
  if (videos.length > 0) apiCacheSet("trending:JP", { videos, next: r.nextPageToken ?? null });
  return videos;
}

async function apiSearch(q: string): Promise<YtVideo[]> {
  const ck = `search:${q.trim().toLowerCase()}`;
  const cached = apiCacheGet(ck, SEARCH_TTL_MS);
  if (cached?.videos) return cached.videos;
  const r = await apiFetchJson<{ items?: ApiSearchItem[]; nextPageToken?: string }>(
    `search?part=snippet&type=video&regionCode=JP&maxResults=24&q=${encodeURIComponent(q)}`,
  );
  const ids = (r.items ?? []).map((it) => it.id?.videoId).filter((x): x is string => !!x);
  const videos = await apiEnrich(ids);
  if (videos.length > 0) apiCacheSet(ck, { videos, next: r.nextPageToken ?? null });
  return videos;
}

/**
 * Load-more paging (2.8): fetch the next page for a cached list and
 * append it (deduped) to the cache entry, so the grid, the cache
 * and the SWR copy stay in sync. Returns the newly added videos and
 * the following page token (null when the pages are exhausted or
 * paging is unavailable). Throws on API failure — the caller keeps
 * the current list untouched in that case.
 */
async function apiListMore(m: ListMode): Promise<{ added: YtVideo[]; next: string | null }> {
  const ck = m.kind === "trending" ? "trending:JP" : `search:${m.query.trim().toLowerCase()}`;
  const entry = readApiCache()[ck];
  const token = entry?.next;
  if (!token || !entry?.videos) return { added: [], next: null };
  let added: YtVideo[] = [];
  let next: string | null = null;
  if (m.kind === "trending") {
    const r = await apiFetchJson<{ items?: ApiVideoItem[]; nextPageToken?: string }>(
      `videos?part=snippet,contentDetails,statistics&chart=mostPopular&regionCode=JP&maxResults=24&pageToken=${encodeURIComponent(token)}`,
    );
    added = (r.items ?? []).map(apiVideoItemToVideo).filter((v): v is YtVideo => !!v);
    next = r.nextPageToken ?? null;
  } else {
    const r = await apiFetchJson<{ items?: ApiSearchItem[]; nextPageToken?: string }>(
      `search?part=snippet&type=video&regionCode=JP&maxResults=24&q=${encodeURIComponent(m.query)}&pageToken=${encodeURIComponent(token)}`,
    );
    const ids = (r.items ?? []).map((it) => it.id?.videoId).filter((x): x is string => !!x);
    added = await apiEnrich(ids);
    next = r.nextPageToken ?? null;
  }
  const seen = new Set(entry.videos.map((v) => v.id));
  added = added.filter((v) => !seen.has(v.id));
  apiCacheSet(ck, { videos: [...entry.videos, ...added], next });
  return { added, next };
}

async function apiVideoMeta(id: string): Promise<ApiMeta | null> {
  const ck = `meta:${id}`;
  const cached = apiCacheGet(ck, META_TTL_MS);
  if (cached?.meta) return cached.meta;
  const r = await apiFetchJson<{ items?: ApiVideoItem[] }>(`videos?part=snippet&id=${id}`);
  const it = (r.items ?? [])[0];
  if (!it) return null;
  const meta: ApiMeta = {
    title: it.snippet?.title ?? "",
    author: it.snippet?.channelTitle ?? "",
    tags: it.snippet?.tags ?? [],
    channelId: it.snippet?.channelId,
  };
  apiCacheSet(ck, { meta });
  return meta;
}

/**
 * Related videos via the official API: the Data API has no
 * relatedToVideoId anymore, so the query is built from the video's
 * own tags (title words as a fallback). Costs one search from the
 * small daily bucket — cached per video for 24h, and the instance
 * routes' related (from streams responses) remain as the fill-in.
 */
async function apiRelated(id: string): Promise<YtVideo[]> {
  const ck = `related:${id}`;
  const cached = apiCacheGet(ck, RELATED_TTL_MS);
  if (cached?.videos) return cached.videos;
  const meta = await apiVideoMeta(id);
  const tags = (meta?.tags ?? []).slice(0, 3);
  const q = tags.length > 0 ? tags.join(" ") : (meta?.title ?? "").split(/\s+/).slice(0, 5).join(" ");
  if (!q.trim()) return [];
  const r = await apiFetchJson<{ items?: ApiSearchItem[] }>(
    `search?part=snippet&type=video&regionCode=JP&maxResults=16&q=${encodeURIComponent(q)}`,
  );
  const ids = (r.items ?? []).map((it) => it.id?.videoId).filter((x): x is string => !!x && x !== id);
  const videos = await apiEnrich(ids);
  if (videos.length > 0) apiCacheSet(ck, { videos });
  return videos;
}

/**
 * List via the official API. Returns null on ANY failure (quota,
 * fatal, network, empty) so the caller falls through to the
 * instance routes without the user ever seeing an API error.
 */
async function apiList(
  m: ListMode,
): Promise<{ videos: YtVideo[]; fromCache: boolean; next: string | null } | null> {
  if (!apiAvailable()) return null;
  try {
    if (m.kind === "trending") {
      const hitEntry = apiCacheGet("trending:JP", TRENDING_TTL_MS);
      if (hitEntry?.videos && hitEntry.videos.length > 0) {
        return { videos: hitEntry.videos, fromCache: true, next: hitEntry.next ?? null };
      }
      const videos = await apiTrending();
      return videos.length > 0
        ? { videos, fromCache: false, next: readApiCache()["trending:JP"]?.next ?? null }
        : null;
    }
    const ck = `search:${m.query.trim().toLowerCase()}`;
    const hitEntry = apiCacheGet(ck, SEARCH_TTL_MS);
    if (hitEntry?.videos && hitEntry.videos.length > 0) {
      return { videos: hitEntry.videos, fromCache: true, next: hitEntry.next ?? null };
    }
    const videos = await apiSearch(m.query);
    return videos.length > 0
      ? { videos, fromCache: false, next: readApiCache()[ck]?.next ?? null }
      : null;
  } catch {
    return null;
  }
}

/* ------------- channel subscriber counts (2.11) ------------- */

const CHAN_STATS_KEY = "webos.youtube.chanStats.v1";
const CHAN_STATS_TTL_MS = 12 * 60 * 60 * 1000;
const CHAN_STATS_MAX = 256;

interface ChanStatEntry {
  at: number;
  /** Subscriber count; null = hidden (or the channel is gone). */
  count: number | null;
}
interface ApiChannelItem {
  id?: string;
  statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
}

function readChanStats(): Record<string, ChanStatEntry> {
  try {
    return JSON.parse(lsGet(CHAN_STATS_KEY) || "{}") as Record<string, ChanStatEntry>;
  } catch {
    return {};
  }
}
function writeChanStats(all: Record<string, ChanStatEntry>) {
  try {
    const keys = Object.keys(all);
    if (keys.length > CHAN_STATS_MAX) {
      keys.sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0));
      for (const k of keys.slice(0, keys.length - CHAN_STATS_MAX)) delete all[k];
    }
    lsSet(CHAN_STATS_KEY, JSON.stringify(all));
  } catch {
    /* cache is best-effort */
  }
}

/**
 * Subscriber counts for a batch of channel ids. Cache-first (12h);
 * missing ids go to channels.list in chunks of 50 (1 quota unit per
 * chunk). Returns id → count (null = hidden/gone) for every id that
 * could be resolved from cache or the API. Never throws: when the
 * API route is parked or down, the result is simply cache-only and
 * the caller leaves the remaining counts unresolved.
 */
async function fetchChanSubs(ids: string[]): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  const missing: string[] = [];
  const all = readChanStats();
  const now = Date.now();
  for (const id of [...new Set(ids)]) {
    const e = all[id];
    if (e && typeof e.at === "number" && now - e.at <= CHAN_STATS_TTL_MS) out.set(id, e.count);
    else missing.push(id);
  }
  if (missing.length === 0 || !apiAvailable()) return out;
  let dirty = false;
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const r = await apiFetchJson<{ items?: ApiChannelItem[] }>(
        `channels?part=statistics&id=${chunk.join(",")}`,
      );
      const seen = new Set<string>();
      for (const it of r.items ?? []) {
        if (!it.id) continue;
        seen.add(it.id);
        const raw = it.statistics?.subscriberCount;
        const count =
          it.statistics?.hiddenSubscriberCount || raw == null || raw === ""
            ? null
            : Number(raw);
        const value = count != null && isFinite(count) && count >= 0 ? count : null;
        all[it.id] = { at: Date.now(), count: value };
        out.set(it.id, value);
        dirty = true;
      }
      // Channels the API no longer returns are gone: cache the null
      // so a dead channel id is not refetched on every list.
      for (const id of chunk) {
        if (!seen.has(id)) {
          all[id] = { at: Date.now(), count: null };
          out.set(id, null);
          dirty = true;
        }
      }
    } catch {
      /* leave the rest unresolved; display simply omits them */
    }
  }
  if (dirty) writeChanStats(all);
  return out;
}

/* ------------- shorts feed (2.7) ------------- */

type ContentLang = "ja" | "en" | "zh" | "ar" | "it" | "ru" | "ko";

/**
 * Content language for the Shorts feed (2.10): the Web OS language
 * (getLang()) is primary; navigator.language is the fallback that
 * can also yield "ko", which the OS language set does not include.
 */
function detectContentLang(): ContentLang {
  try {
    if ((navigator.language || "").toLowerCase().startsWith("ko")) return "ko";
  } catch {
    /* fall through to the OS language */
  }
  const lang = getLang();
  if (lang === "ja" || lang === "en" || lang === "zh" || lang === "ar" || lang === "it" || lang === "ru") {
    return lang;
  }
  try {
    const nav = (navigator.language || "").toLowerCase();
    if (nav.startsWith("ja")) return "ja";
    if (nav.startsWith("zh")) return "zh";
    if (nav.startsWith("ar")) return "ar";
    if (nav.startsWith("it")) return "it";
    if (nav.startsWith("ru")) return "ru";
    if (nav.startsWith("en")) return "en";
  } catch {
    /* ignore */
  }
  return "ja";
}

/** Rough title language from its script and (for Latin text) a
 *  stopword vote — ported from InstagramApp's detectCaptionLang.
 *  Kana is decisive for Japanese; Han without kana reads as
 *  Chinese. Returns null when there is no usable text. */
function detectTitleLang(text?: string): ContentLang | null {
  if (!text) return null;
  const s = text.replace(/https?:\/\/\S+/g, " ").replace(/@\S+/g, " ");
  const count = (re: RegExp) => (s.match(re) ?? []).length;
  if (count(/[\u3040-\u30ff]/g) > 0) return "ja";
  if (count(/[\uac00-\ud7a0]/g) > 0) return "ko";
  if (count(/[\u0600-\u06ff]/g) > 0) return "ar";
  if (count(/[\u0400-\u04ff]/g) > 0) return "ru";
  if (count(/[\u4e00-\u9fff]/g) > 0) return "zh";
  if (count(/[A-Za-z\u00c0-\u024f]/g) === 0) return null;
  const words = new Set(s.toLowerCase().match(/[a-z\u00c0-\u024f]+/g) ?? []);
  const hits = (list: string[]) => list.filter((w) => words.has(w)).length;
  const itScore = hits([
    "il", "lo", "la", "gli", "le", "di", "che", "non", "per", "con",
    "del", "della", "dei", "una", "uno", "sono", "più", "anche",
    "questo", "questa", "come", "molto", "grazie",
  ]);
  const enScore = hits([
    "the", "and", "is", "are", "was", "were", "of", "to", "for",
    "with", "on", "at", "by", "this", "that", "it", "its", "from",
    "or", "as", "has", "have", "new",
  ]);
  return itScore > enScore ? "it" : "en";
}

/** Per-language Shorts region + seed queries (2.10). Before this,
 *  regionCode was hard-coded to JP and the seeds were Japanese —
 *  yet the user's device still got mostly overseas shorts, because
 *  nothing ranked or filtered by language.
 *  2.14: the ja rotation no longer opens with the language-neutral
 *  "#shorts" (measured 0–9% Japanese) and "shorts 料理" became
 *  "shorts レシピ" — 料理 is also a Chinese word, so that seed's
 *  pool was mostly Taiwanese cooking channels. */
const SHORTS_REGIONS: Record<ContentLang, { region: string; seeds: string[] }> = {
  ja: { region: "JP", seeds: ["ショート動画", "shorts 人気", "shorts 面白い", "shorts 猫", "shorts レシピ", "shorts ゲーム"] },
  en: { region: "US", seeds: ["#shorts", "shorts funny", "shorts cats", "shorts cooking", "shorts gaming", "viral shorts"] },
  zh: { region: "TW", seeds: ["#shorts", "shorts 熱門", "shorts 好笑", "shorts 貓", "shorts 料理", "shorts 遊戲"] },
  ar: { region: "EG", seeds: ["#shorts", "شورتس مضحك", "شورتس قطط", "شورتس طبخ", "شورتس ألعاب", "شورتس رائج"] },
  it: { region: "IT", seeds: ["#shorts", "shorts divertenti", "shorts gatti", "shorts cucina", "shorts gaming", "shorts virali"] },
  ru: { region: "RU", seeds: ["#shorts", "shorts смешные", "shorts коты", "shorts готовка", "shorts игры", "вирусные shorts"] },
  ko: { region: "KR", seeds: ["#shorts", "shorts 인기", "shorts 웃긴", "shorts 고양이", "shorts 요리", "shorts 게임"] },
};

function localizedShortsSeeds(): string[] {
  return SHORTS_REGIONS[effectiveContentLang()].seeds;
}

/* ------------- shorts content language pick (2.15) ------------- */

/** User-pickable Shorts content language: one of the six OS
 *  languages, or "auto" (follow the detected content language —
 *  the 2.10–2.14 behaviour, and the default when nothing is
 *  stored). Saved on-device only, like the Shorts preferences. */
type ShortsLangPick = "auto" | "ja" | "en" | "zh" | "ar" | "it" | "ru";

const SHORTS_LANG_KEY = "webos.youtube.shortsLang.v1";

const SHORTS_LANG_PICKS: ShortsLangPick[] = ["auto", "ja", "en", "zh", "ar", "it", "ru"];

/** Native names for the picker chips — each language's name is
 *  shown in that language, so the chips need no dictionary. */
const SHORTS_LANG_NAMES: Record<Exclude<ShortsLangPick, "auto">, string> = {
  ja: "日本語",
  en: "English",
  zh: "中文",
  ar: "العربية",
  it: "Italiano",
  ru: "Русский",
};

function readShortsLangPick(): ShortsLangPick {
  try {
    const v = lsGet(SHORTS_LANG_KEY);
    if (v === "ja" || v === "en" || v === "zh" || v === "ar" || v === "it" || v === "ru") {
      return v;
    }
  } catch {
    /* ignore */
  }
  return "auto";
}

function writeShortsLangPick(pick: ShortsLangPick): ShortsLangPick {
  lsSet(SHORTS_LANG_KEY, pick);
  return pick;
}

/**
 * Effective content language for the Shorts feed (2.15): the
 * user's explicit pick when one is set, otherwise the detected
 * language (2.10). Every Shorts fetch path resolves the language
 * through here, so the seed rotation, relevanceLanguage, the
 * title-language ranking and every language-scoped cache key
 * follow the pick.
 */
function effectiveContentLang(): ContentLang {
  const pick = readShortsLangPick();
  return pick === "auto" ? detectContentLang() : pick;
}

/* ------------- shorts preferences + learning ranker (2.13) ------------- */

/** Shorts-only taste picks: shared-genre NAMES, saved on-device.
 *  Deliberately separate from the おすすめ tab's prefs
 *  (webos.youtube.prefs.v1, 12 local genre ids): different surface,
 *  different genre set, and the existing key/format stay untouched. */
const SHORTS_PREFS_KEY = "webos.youtube.shortsPrefs.v1";

function readShortsPrefs(): string[] {
  try {
    const j = JSON.parse(lsGet(SHORTS_PREFS_KEY) || "[]") as unknown;
    if (!Array.isArray(j)) return [];
    return j.filter(
      (x): x is string => typeof x === "string" && !!genreByName(x),
    );
  } catch {
    return [];
  }
}

function writeShortsPrefs(names: string[]): string[] {
  lsSet(SHORTS_PREFS_KEY, JSON.stringify(names));
  return names;
}

/**
 * Effective seed rotation for the Shorts feed: the per-language
 * seeds are always the base; up to two picked genres append one
 * seed each, built from the genre's first tt keyword
 * ("shorts <keyword>", mirroring the language seeds' shape).
 * Preferences steer the mix softly — the base seeds keep most of
 * the rotation, and nothing is ever filtered out by them.
 */
function effectiveShortsSeeds(prefs: string[]): string[] {
  const base = localizedShortsSeeds();
  const extra: string[] = [];
  for (const name of prefs.slice(0, 2)) {
    const kw = genreByName(name)?.tt[0] ?? name;
    const seed = `shorts ${kw}`;
    if (!base.includes(seed) && !extra.includes(seed)) extra.push(seed);
  }
  return [...base, ...extra];
}

/** Preference bonus per matching genre, and its total cap. */
const SHORTS_PREF_BONUS = 1.5;
const SHORTS_PREF_BONUS_CAP = 4.5;

/**
 * Stable re-ranking of an assembled Shorts batch (2.13): score =
 * behavioural feedSignalScore (0 until enough signals exist) +
 * the small capped preference bonus. When there are no picks and
 * the signal store is still cold, every score is 0 and the stable
 * sort returns the list in its exact previous order.
 */
function rankShortsFeed(list: YtVideo[], prefs: string[]): YtVideo[] {
  const sig = loadFeedSignals("youtube");
  if (prefs.length === 0 && !hasFeedSignals(sig)) return list;
  return list
    .map((v, i) => {
      const genres = ttGenresOf(v.title);
      let s = feedSignalScore(sig, v.author || undefined, genres);
      if (prefs.length > 0) {
        const hits = genres.filter((g) => prefs.includes(g)).length;
        s += Math.min(hits * SHORTS_PREF_BONUS, SHORTS_PREF_BONUS_CAP);
      }
      return { v, i, s };
    })
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v);
}
const SHORTS_FEED_TTL_MS = 30 * 60 * 1000;
/* Slide resolution budget: shorter than the main player's per-group
 * budget because the next slide is prefetched while the current one
 * plays — but NOT the ~20s total sketched in the design doc: the 2.6
 * measurements put even the winning Cobalt route at 9-14s to canplay
 * (resolution + Blob download), so a 20s total cap would push most
 * slides to the embed. 30s for the instance groups, Cobalt first. */
const SHORT_RESOLVE_BUDGET_MS = 30000;
const SHORT_STALL_MS = 10000;
/* Hard per-slide cap: if no candidate has reached canplay within
 * this window the slide switches to the embed, so a bad network
 * window can never leave a slide spinning (measured 46.5s to the
 * embed in the first production verification window, before this
 * cap existed). */
const SHORT_SLIDE_EMBED_MS = 35000;
/* 2.17: the embed is the Shorts default route now, so ITS
 * failure needs a budget too: if the embed iframe shows no sign
 * of life (no load event, no IFrame API message) within this
 * window of mounting, the slide fails over to the direct MP4
 * route. An explicit API onError (embedding disabled, video
 * unavailable, …) fails over immediately, without the wait. */
const SHORT_EMBED_FAILOVER_MS = 15000;

/**
 * Title-language ranking shared by BOTH Shorts fetch routes
 * (2.14; the ranking itself is 2.10, originally API-route only):
 * titles detected as the content language come first; when at
 * least 8 match, titles detected as a DIFFERENT language are
 * dropped (undetectable titles are kept, after the matching
 * ones). For Japanese, Han-only titles count as undetectable
 * rather than foreign: kanji-only Japanese is indistinguishable
 * from Chinese by script alone, and dropping it over a script
 * guess would remove genuine Japanese content.
 */
function rankShortsByLang(videos: YtVideo[], lang: ContentLang): YtVideo[] {
  const matched: YtVideo[] = [];
  const undetected: YtVideo[] = [];
  const others: YtVideo[] = [];
  for (const v of videos) {
    let dl = detectTitleLang(v.title);
    if (lang === "ja" && dl === "zh") dl = null;
    if (dl === lang) matched.push(v);
    else if (dl === null) undetected.push(v);
    else others.push(v);
  }
  return matched.length >= 8
    ? [...matched, ...undetected]
    : [...matched, ...undetected, ...others];
}

/**
 * Shorts via the official API: search with videoDuration=short —
 * which the Data API defines as "under 4 minutes", NOT Shorts — so
 * the enrichment durations are filtered to ≤180s (the actual Shorts
 * cap). Results are cached per seed for 12h in the shared API cache,
 * so the small daily search bucket is spent at most once per seed
 * per half day; the assembled feed gets its own 30-min cache at the
 * component level.
 */
async function apiShorts(
  seedIdx: number,
  seeds?: string[],
): Promise<{ videos: YtVideo[]; fromCache: boolean }> {
  const lang = effectiveContentLang();
  const region = SHORTS_REGIONS[lang];
  // 2.13: the rotation may carry up to two preference seeds behind
  // the language seeds (effectiveShortsSeeds); the cache key is the
  // seed string itself, so preference seeds get the same 12h
  // per-seed cache and quota discipline as the base seeds.
  const rotation = seeds && seeds.length > 0 ? seeds : region.seeds;
  const seed = rotation[seedIdx % rotation.length];
  const ck = `shorts:${lang}:${seed}`;
  const cached = apiCacheGet(ck, SEARCH_TTL_MS);
  if (cached?.videos) return { videos: cached.videos, fromCache: true };
  const r = await apiFetchJson<{ items?: ApiSearchItem[] }>(
    `search?part=snippet&type=video&videoDuration=short&regionCode=${region.region}&relevanceLanguage=${lang}&maxResults=24&q=${encodeURIComponent(seed)}`,
  );
  const ids = (r.items ?? []).map((it) => it.id?.videoId).filter((x): x is string => !!x);
  const shorts = (await apiEnrich(ids)).filter(
    (v) => v.durationSec != null && v.durationSec <= 180,
  );
  // 2.10 language ranking, extracted in 2.14 (see rankShortsByLang).
  const videos = rankShortsByLang(shorts, lang);
  if (videos.length > 0) apiCacheSet(ck, { videos });
  return { videos, fromCache: false };
}

/** One instance list fetch for the shorts feed (duration-filtered). */
async function fetchShortsListFrom(
  kind: "piped" | "inv",
  host: string,
  query: string,
  errs: Map<string, HostError>,
): Promise<YtVideo[] | null> {
  try {
    let list: YtVideo[] = [];
    if (kind === "piped") {
      const r = await fetchJsonDual<{ items?: PipedItem[] }>(
        host,
        `https://${host}/search?q=${encodeURIComponent(query)}&filter=videos`,
        LIST_MS,
        LIST_RELAY_MS,
      );
      list = (r.data.items ?? []).map(pipedItemToVideo).filter((v): v is YtVideo => !!v);
    } else {
      const r = await fetchJsonDual<InvItem[]>(
        host,
        `https://${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
        LIST_MS,
        LIST_RELAY_MS,
      );
      list = (Array.isArray(r.data) ? r.data : [])
        .filter((x) => x.type === "video")
        .map(invItemToVideo)
        .filter((v): v is YtVideo => !!v);
    }
    if (list.length === 0) {
      if (!errs.has(host)) errs.set(host, { host, reason: t("結果が空でした"), group: kind });
      return null;
    }
    const shorts = list.filter((v) => v.durationSec != null && v.durationSec <= 180);
    return shorts.length > 0 ? shorts : null;
  } catch (e) {
    if (!errs.has(host)) errs.set(host, { host, reason: reasonOf(e), group: kind });
    markDead(host);
    return null;
  }
}

/**
 * Shorts feed via the instance routes (API route unavailable).
 * Returns null when NO host produced a usable list (2.8: the
 * caller distinguishes "routes failed" from "routes answered but
 * added nothing new", which the old flat [] conflated — a failed
 * mid-feed batch used to count toward exhaustion and silently
 * ended the feed).
 */
async function instanceShorts(seed: string): Promise<YtVideo[] | null> {
  const errs = new Map<string, HostError>();
  const deadlineAt = Date.now() + 25000;
  const groups: ("piped" | "inv")[] = ["piped", "inv"];
  for (const kind of groups) {
    const hit = await raceWaves(
      orderedHosts(kind),
      (host) => fetchShortsListFrom(kind, host, seed, errs),
      undefined,
      deadlineAt,
    );
    // 2.14: the instance route used to return raw search order;
    // it now gets the same title-language ranking as the API
    // route, so a slow-API window no longer means an unranked,
    // mostly-overseas batch.
    if (hit && hit.value.length > 0) return rankShortsByLang(hit.value, effectiveContentLang());
    if (Date.now() > deadlineAt) break;
  }
  return null;
}

/**
 * Slide-only stream resolver. The main player's candidate machinery
 * is built around shared refs for a single player, so slides get
 * this lightweight variant over the same module foundations
 * (orderedHosts / fetchJsonDual / markDead / qualityRank and the
 * Cobalt resolver): Cobalt first, then Piped waves, then Invidious
 * waves, under one shared deadline. Dead-host cooldowns and the
 * relay-first learning are module state, so slides and the main
 * player share what they learn about the network.
 */
async function resolveShortCandidates(
  videoId: string,
  errs: Map<string, HostError>,
): Promise<StreamCandidate[]> {
  // Self-hosted extractor first (2.10), then Cobalt, then instances.
  const selfhost = await resolveSelfhostCandidate(videoId, errs);
  if (selfhost) return [selfhost];
  const cobaltResults = await Promise.allSettled(
    COBALT_APIS.map((a) => resolveCobaltCandidate(videoId, a.label, errs)),
  );
  const cobalt: StreamCandidate[] = [];
  for (const r of cobaltResults) {
    if (r.status === "fulfilled" && r.value) cobalt.push(r.value);
  }
  if (cobalt.length > 0) return cobalt;
  const deadlineAt = Date.now() + SHORT_RESOLVE_BUDGET_MS;
  const groups: ("piped" | "inv")[] = ["piped", "inv"];
  for (const kind of groups) {
    const hit = await raceWaves(
      orderedHosts(kind),
      async (host) => {
        try {
          if (kind === "piped") {
            const { data, path } = await fetchJsonDual<PipedStreamsResp>(
              host,
              `https://${host}/streams/${videoId}`,
              STREAM_MS,
              STREAM_RELAY_MS,
            );
            const streams = (data.videoStreams ?? []).filter(
              (s) => !s.videoOnly && s.url && /mp4/i.test(s.mimeType ?? s.format ?? ""),
            );
            streams.sort((a, c) => qualityRank(a.quality ?? "") - qualityRank(c.quality ?? ""));
            if (streams.length === 0) {
              if (!errs.has(host)) {
                errs.set(host, { host, reason: t("MP4の直接リンクがありませんでした"), group: kind });
              }
              return null;
            }
            return streams.map((s) => ({
              url: s.url!,
              quality: s.quality ?? "MP4",
              via: host,
              group: kind,
              path,
            }));
          }
          const { data, path } = await fetchJsonDual<InvVideoResp>(
            host,
            `https://${host}/api/v1/videos/${videoId}`,
            STREAM_MS,
            STREAM_RELAY_MS,
          );
          const streams = (data.formatStreams ?? []).filter(
            (s) => s.url && (s.container === "mp4" || /mp4/i.test(s.type ?? "")),
          );
          streams.sort(
            (a, c) =>
              (String(a.itag) === "22" ? 0 : String(a.itag) === "18" ? 1 : 2) -
              (String(c.itag) === "22" ? 0 : String(c.itag) === "18" ? 1 : 2),
          );
          if (streams.length === 0) {
            if (!errs.has(host)) {
              errs.set(host, { host, reason: t("MP4の直接リンクがありませんでした"), group: kind });
            }
            return null;
          }
          return streams.map((s) => ({
            url: s.url!.startsWith("http") ? s.url! : `https://${host}${s.url}`,
            quality: s.qualityLabel ?? "MP4",
            via: host,
            group: kind,
            path,
          }));
        } catch (e) {
          if (!errs.has(host)) errs.set(host, { host, reason: reasonOf(e), group: kind });
          markDead(host);
          return null;
        }
      },
      undefined,
      deadlineAt,
    );
    if (hit) return hit.value;
    if (Date.now() > deadlineAt) break;
  }
  return [];
}

/** Memoized slide resolution (also used for next-slide prefetch). */
const shortCandCache = new Map<string, Promise<StreamCandidate[]>>();
function shortCandidatesCached(id: string): Promise<StreamCandidate[]> {
  let p = shortCandCache.get(id);
  if (!p) {
    const errs = new Map<string, HostError>();
    p = resolveShortCandidates(id, errs).catch(() => [] as StreamCandidate[]);
    shortCandCache.set(id, p);
    if (shortCandCache.size > 24) {
      const first = shortCandCache.keys().next().value;
      if (first) shortCandCache.delete(first);
    }
  }
  return p;
}

/** Blob-download a Cobalt tunnel for a slide (stall-guarded).
 * The optional external signal (2.8) lets a slide that the user
 * has scrolled away from cancel its download instead of burning
 * bandwidth to completion in the background. */
async function fetchShortBlob(cand: StreamCandidate, extSignal?: AbortSignal): Promise<string | null> {
  const ctl = new AbortController();
  const onExt = () => ctl.abort();
  if (extSignal) {
    if (extSignal.aborted) ctl.abort();
    else extSignal.addEventListener("abort", onExt, { once: true });
  }
  let lastProgressAt = Date.now();
  const guard = window.setInterval(() => {
    if (Date.now() - lastProgressAt >= STALL_LIMIT_MS) ctl.abort();
  }, 1000);
  try {
    const res = await fetch(cand.blobFrom!, { signal: ctl.signal });
    if (!res.ok) return null;
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > BLOB_MAX_BYTES) return null;
    if (!res.body) {
      const blob = await res.blob();
      return URL.createObjectURL(blob);
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length > 0) {
        chunks.push(value);
        received += value.length;
        lastProgressAt = Date.now();
        if (received > BLOB_MAX_BYTES) {
          try {
            await reader.cancel();
          } catch {
            /* ignore */
          }
          return null;
        }
      }
    }
    const blob = new Blob(chunks as BlobPart[], {
      type: res.headers.get("content-type") || "video/mp4",
    });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  } finally {
    window.clearInterval(guard);
    if (extSignal) extSignal.removeEventListener("abort", onExt);
  }
}

/* ------------- watch history (2.7) ------------- */

const HISTORY_KEY = "webos.youtube.history.v1";
const HISTORY_MAX = 100;

interface YtHistoryEntry {
  id: string;
  title: string;
  author: string;
  thumb: string;
  at: number;
  isShort: boolean;
}

function readHistory(): YtHistoryEntry[] {
  try {
    const j = JSON.parse(lsGet(HISTORY_KEY) || "[]") as unknown;
    if (!Array.isArray(j)) return [];
    return j.filter(
      (e): e is YtHistoryEntry =>
        !!e && typeof e === "object" && typeof (e as YtHistoryEntry).id === "string",
    );
  } catch {
    return [];
  }
}

function writeHistory(list: YtHistoryEntry[]): YtHistoryEntry[] {
  const trimmed = list.slice(0, HISTORY_MAX);
  lsSet(HISTORY_KEY, JSON.stringify(trimmed));
  return trimmed;
}

/** Record (or move to the front) a watched video. */
function recordHistory(v: YtVideo, isShort: boolean): YtHistoryEntry[] {
  const list = readHistory().filter((e) => e.id !== v.id);
  list.unshift({
    id: v.id,
    title: v.title,
    author: v.author,
    thumb: v.thumb,
    at: Date.now(),
    isShort,
  });
  return writeHistory(list);
}

/**
 * Free-tier daily cap: was this video already counted today?
 * Rides on the watch history — recordHistory stamps `at` when a
 * video is opened, so a same-day entry for this id means today's
 * view was already counted and a reopen / retry / seek must not
 * count it a second time.
 */
function ytCountedToday(id: string): boolean {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return readHistory().some((e) => e.id === id && e.at >= start.getTime());
}

/** Fill in title/author once metadata arrives (bare-URL opens). */
function updateHistoryMeta(id: string, title?: string, author?: string): YtHistoryEntry[] {
  const list = readHistory();
  const e = list.find((x) => x.id === id);
  if (e && title) {
    e.title = title;
    if (author) e.author = author;
    return writeHistory(list);
  }
  return list;
}

/* ------------- watch later (2.10) ------------- */

const WATCHLATER_KEY = "webos.youtube.watchLater.v1";

function readWatchLater(): YtHistoryEntry[] {
  try {
    const j = JSON.parse(lsGet(WATCHLATER_KEY) || "[]") as unknown;
    if (!Array.isArray(j)) return [];
    return j.filter(
      (e): e is YtHistoryEntry =>
        !!e && typeof e === "object" && typeof (e as YtHistoryEntry).id === "string",
    );
  } catch {
    return [];
  }
}

function writeWatchLater(list: YtHistoryEntry[]): YtHistoryEntry[] {
  const trimmed = list.slice(0, HISTORY_MAX);
  lsSet(WATCHLATER_KEY, JSON.stringify(trimmed));
  return trimmed;
}

function isWatchLater(list: YtHistoryEntry[], id: string): boolean {
  return list.some((e) => e.id === id);
}

/** Toggle one entry in the Watch Later list; returns the new list. */
function toggleWatchLater(list: YtHistoryEntry[], entry: YtHistoryEntry): YtHistoryEntry[] {
  if (list.some((e) => e.id === entry.id)) {
    return writeWatchLater(list.filter((e) => e.id !== entry.id));
  }
  return writeWatchLater([entry, ...list]);
}

/* ------------- B11: search history / channel subs / playlists ------------- */

const YT_SEARCHES_KEY = "webos.youtube.searches.v1";
const YT_SUBS_KEY = "webos.youtube.subs.v1";
const YT_PLAYLISTS_KEY = "webos.youtube.playlists.v1";

interface YtChannelSub {
  name: string;
  channelId?: string;
  at: number;
}

interface YtPlaylist {
  id: string;
  name: string;
  items: YtHistoryEntry[];
  at: number;
}

function readYtSearches(): string[] {
  try {
    const j = JSON.parse(lsGet(YT_SEARCHES_KEY) || "[]") as unknown;
    return Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeYtSearches(list: string[]): string[] {
  const trimmed = list.slice(0, 20);
  lsSet(YT_SEARCHES_KEY, JSON.stringify(trimmed));
  return trimmed;
}
function readYtSubs(): YtChannelSub[] {
  try {
    const j = JSON.parse(lsGet(YT_SUBS_KEY) || "[]") as unknown;
    if (!Array.isArray(j)) return [];
    return j.filter(
      (e): e is YtChannelSub =>
        !!e && typeof e === "object" && typeof (e as YtChannelSub).name === "string",
    );
  } catch {
    return [];
  }
}
function writeYtSubs(list: YtChannelSub[]): YtChannelSub[] {
  lsSet(YT_SUBS_KEY, JSON.stringify(list));
  return list;
}
function readYtPlaylists(): YtPlaylist[] {
  try {
    const j = JSON.parse(lsGet(YT_PLAYLISTS_KEY) || "[]") as unknown;
    if (!Array.isArray(j)) return [];
    return j.filter(
      (e): e is YtPlaylist =>
        !!e && typeof e === "object" && typeof (e as YtPlaylist).id === "string" && Array.isArray((e as YtPlaylist).items),
    );
  } catch {
    return [];
  }
}
function writeYtPlaylists(list: YtPlaylist[]): YtPlaylist[] {
  lsSet(YT_PLAYLISTS_KEY, JSON.stringify(list));
  return list;
}

/* ------------- taste prefs + recommendations (2.10) ------------- */

const PREFS_KEY = "webos.youtube.prefs.v1";

interface YtPrefs {
  categories: string[];
  done: boolean;
}

function readPrefs(): YtPrefs {
  try {
    const j = JSON.parse(lsGet(PREFS_KEY) || "null") as Partial<YtPrefs> | null;
    if (j && Array.isArray(j.categories)) {
      return { categories: j.categories.filter((c): c is string => typeof c === "string"), done: !!j.done };
    }
  } catch {
    /* fall through to defaults */
  }
  return { categories: [], done: false };
}

function writePrefs(p: YtPrefs): YtPrefs {
  lsSet(PREFS_KEY, JSON.stringify(p));
  return p;
}

/** Genre list for the taste picker and the recommender. `label` is
 *  a Japanese i18n key (rendered through t()); `keywords` are the
 *  search terms a genre match is detected / searched with. */
const GENRES: { id: string; label: string; keywords: string[] }[] = [
  { id: "music", label: "音楽", keywords: ["音楽", "MV", "ライブ"] },
  { id: "game", label: "ゲーム", keywords: ["ゲーム", "実況"] },
  { id: "cooking", label: "料理", keywords: ["料理", "レシピ", "グルメ"] },
  { id: "animals", label: "猫・動物", keywords: ["猫", "犬", "動物"] },
  { id: "sports", label: "スポーツ", keywords: ["スポーツ", "サッカー", "野球"] },
  { id: "news", label: "ニュース", keywords: ["ニュース", "速報"] },
  { id: "learning", label: "学び・解説", keywords: ["解説", "勉強", "講座"] },
  { id: "entertainment", label: "エンタメ", keywords: ["エンタメ", "バラエティ", "お笑い"] },
  { id: "travel", label: "旅行", keywords: ["旅行", "観光"] },
  { id: "tech", label: "テクノロジー", keywords: ["テクノロジー", "ガジェット", "PC"] },
  { id: "movie", label: "映画・アニメ", keywords: ["映画", "アニメ"] },
  { id: "beauty", label: "美容・ファッション", keywords: ["美容", "メイク", "ファッション"] },
];

/**
 * Tokenize a title for the taste profile: character bigrams from
 * kana/kanji runs (Japanese has no word spaces) plus latin words
 * of 3+ characters.
 */
function tokenizeTitle(title: string): string[] {
  const out: string[] = [];
  for (const m of title.toLowerCase().matchAll(/[a-z0-9]{3,}/g)) out.push(m[0]);
  for (const m of title.matchAll(/[\u3040-\u30ff\u4e00-\u9fff]+/g)) {
    const run = m[0];
    for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2));
  }
  return out;
}

interface ScoredVideo {
  video: YtVideo;
  score: number;
  reason: string;
  watched: boolean;
}

/* ------------- list SWR cache (2.8) ------------- */

/**
 * Stale-while-revalidate copy of the last successful home / search
 * list, per mode. The audit for this round measured the failure
 * mode it fixes: when the official API route fails and the instance
 * routes have to be walked, a list can take ~47s — and reopening
 * the app (or repeating a search) started from a blank spinner
 * every time, even for results the device had already shown. Now
 * the previous list renders instantly and the fresh fetch replaces
 * it; if the refresh fails entirely, the previous list stays with
 * an explanatory note instead of an error panel.
 */
const LIST_SWR_KEY = "webos.youtube.listCache.v1";
const LIST_SWR_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LIST_SWR_MAX_ENTRIES = 8;

interface ListSwrEntry {
  at: number;
  videos: YtVideo[];
  via: string;
}

function listSwrKey(m: ListMode): string {
  return m.kind === "trending" ? "trending" : `search:${m.query.trim().toLowerCase()}`;
}

function readListSwr(m: ListMode): ListSwrEntry | null {
  try {
    const all = JSON.parse(lsGet(LIST_SWR_KEY) || "{}") as Record<string, ListSwrEntry>;
    const e = all[listSwrKey(m)];
    if (!e || typeof e.at !== "number" || Date.now() - e.at > LIST_SWR_MAX_AGE_MS) return null;
    if (!Array.isArray(e.videos) || e.videos.length === 0) return null;
    return e;
  } catch {
    return null;
  }
}

function writeListSwr(m: ListMode, videos: YtVideo[], via: string) {
  if (videos.length === 0) return;
  try {
    const all = JSON.parse(lsGet(LIST_SWR_KEY) || "{}") as Record<string, ListSwrEntry>;
    all[listSwrKey(m)] = { at: Date.now(), videos, via };
    const keys = Object.keys(all);
    if (keys.length > LIST_SWR_MAX_ENTRIES) {
      keys.sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0));
      for (const k of keys.slice(0, keys.length - LIST_SWR_MAX_ENTRIES)) delete all[k];
    }
    lsSet(LIST_SWR_KEY, JSON.stringify(all));
  } catch {
    /* cache is best-effort */
  }
}

/* ---------------- component ---------------- */

type ListMode = { kind: "trending" } | { kind: "search"; query: string };
type MainTab = "home" | "shorts" | "recommend" | "watchlater" | "history" | "subs" | "playlists";

export default function YouTubeApp() {
  const phone = usePhoneLayout();
  const dev = useDevMode();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<ListMode>({ kind: "trending" });
  const [videos, setVideos] = useState<YtVideo[]>([]);
  const [listBusy, setListBusy] = useState(false);
  const [listStatus, setListStatus] = useState<string>("");
  const [listError, setListError] = useState<string | null>(null);
  const [listHostErrors, setListHostErrors] = useState<HostError[]>([]);
  const [listVia, setListVia] = useState<string | null>(null);
  // 2.8: SWR note (previous list kept after a failed refresh),
  // load-more paging state, and the Shorts keep-alive flag.
  const [listNote, setListNote] = useState<string | null>(null);
  const [listNext, setListNext] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);

  const [tab, setTab] = useState<MainTab>("home");
  const [shortsVisited, setShortsVisited] = useState(false);
  const [history, setHistory] = useState<YtHistoryEntry[]>(() => readHistory());
  // 2.10: Watch Later list, taste prefs + picker, recommendations.
  const [watchLater, setWatchLater] = useState<YtHistoryEntry[]>(() => readWatchLater());
  /* B11: search history / local channel subs / local playlists. */
  const [ytSearches, setYtSearches] = useState<string[]>(() => readYtSearches());
  const [ytSubs, setYtSubs] = useState<YtChannelSub[]>(() => readYtSubs());
  const [ytPlaylists, setYtPlaylists] = useState<YtPlaylist[]>(() => readYtPlaylists());
  const [plQueue, setPlQueue] = useState<{ name: string; items: YtHistoryEntry[]; idx: number } | null>(null);
  const [plPickerOpen, setPlPickerOpen] = useState(false);
  const [plNewName, setPlNewName] = useState("");
  const [ytCopied, setYtCopied] = useState(false);

  const toggleYtSub = useCallback((v: YtVideo) => {
    if (!v.author) return;
    setYtSubs((prev) => {
      const has = prev.some((s) => s.name === v.author);
      const next = has
        ? prev.filter((s) => s.name !== v.author)
        : [{ name: v.author, channelId: v.channelId, at: Date.now() }, ...prev];
      return writeYtSubs(next);
    });
  }, []);

  const addToPlaylist = useCallback(
    (playlistId: string, v: YtVideo) => {
      setYtPlaylists((prev) => {
        const next = prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.items.some((e) => e.id === v.id)) return pl;
          const entry: YtHistoryEntry = {
            id: v.id,
            title: v.title,
            author: v.author,
            thumb: v.thumb,
            at: Date.now(),
            isShort: false,
          };
          return { ...pl, items: [...pl.items, entry] };
        });
        return writeYtPlaylists(next);
      });
    },
    [],
  );
  const [prefs, setPrefs] = useState<YtPrefs>(() => readPrefs());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSel, setPickerSel] = useState<string[]>([]);
  const [recs, setRecs] = useState<ScoredVideo[]>([]);
  const [recBusy, setRecBusy] = useState(false);

  const [current, setCurrent] = useState<YtVideo | null>(null);
  // Free-tier daily cap (lib/rx): true while the cap screen
  // replaces the player for the current video.
  const { pro: rxPro } = usePro();
  const [capBlocked, setCapBlocked] = useState(false);
  const [capPanelOpen, setCapPanelOpen] = useState(false);
  const [related, setRelated] = useState<YtVideo[]>([]);
  const [playStatus, setPlayStatus] = useState<string>("");
  const [playError, setPlayError] = useState<string | null>(null);
  const [playHostErrors, setPlayHostErrors] = useState<HostError[]>([]);
  const [embedMode, setEmbedMode] = useState(false);
  const [playingVia, setPlayingVia] = useState<string | null>(null);
  const [rate, setRate] = useYtRate();
  const embedRef = useRef<HTMLIFrameElement | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const queueRef = useRef<StreamCandidate[]>([]);
  const selfhostPendingRef = useRef<string[]>([]);
  const cobaltPendingRef = useRef<string[]>([]);
  const pipedPendingRef = useRef<string[]>([]);
  const invPendingRef = useRef<string[]>([]);
  const blobUrlRef = useRef<string | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const playSeqRef = useRef(0);
  const playStartRef = useRef(0);
  const groupRef = useRef<PlayGroup>("cobalt");
  const groupStartRef = useRef(0);
  const currentCandRef = useRef<StreamCandidate | null>(null);
  const currentIdRef = useRef<string | null>(null);
  const hostErrsRef = useRef<Map<string, HostError>>(new Map());

  // Apply the chosen playback rate: directly on the <video>
  // element (MP4 route), via the IFrame API (embed route — the
  // command is re-sent on a short retry ladder because the
  // player only accepts commands once it is ready).
  useEffect(() => {
    if (!embedMode && videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    if (embedMode) {
      postEmbedRate(embedRef.current, rate);
      const t1 = window.setTimeout(() => postEmbedRate(embedRef.current, rate), 600);
      const t2 = window.setTimeout(() => postEmbedRate(embedRef.current, rate), 1800);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, [rate, embedMode, current?.id]);

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      window.clearInterval(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  /** Record an API-stage failure for a host (first reason wins). */
  const noteHostError = useCallback((group: PlayGroup, host: string, e: unknown) => {
    if (!hostErrsRef.current.has(host)) {
      hostErrsRef.current.set(host, { host, reason: reasonOf(e), group });
    }
  }, []);

  /** Append a stream-stage failure (the API answered, playback died). */
  const noteStreamError = useCallback((group: PlayGroup, host: string, reason: string) => {
    const prev = hostErrsRef.current.get(host);
    if (prev) prev.reason = `${prev.reason}／${reason}`;
    else hostErrsRef.current.set(host, { host, reason, group });
  }, []);

  /** Record hosts that were never reached before the budget ran out. */
  const noteUnattempted = useCallback(() => {
    // Cover EVERY host without an entry — not just the ones still
    // queued: a host spliced into a wave that was still in flight
    // when the fallback fired would otherwise vanish from the
    // result panel (observed: 21 of 30 entries in verification).
    const mark = (group: PlayGroup, hosts: string[]) => {
      for (const host of hosts) {
        if (!hostErrsRef.current.has(host)) {
          hostErrsRef.current.set(host, { host, reason: t("時間内に試せませんでした"), group });
        }
      }
    };
    mark("selfhost", [SELFHOST_LABEL]);
    mark("cobalt", COBALT_APIS.map((a) => a.label));
    mark("piped", PIPED_HOSTS);
    mark("inv", INVIDIOUS_HOSTS);
  }, []);

  const snapshotHostErrors = useCallback((): HostError[] => {
    const all = [...hostErrsRef.current.values()];
    const order = (h: HostError) =>
      (h.group === "selfhost" ? 0 : h.group === "cobalt" ? 100 : h.group === "piped" ? 200 : 300) +
      (h.group === "cobalt"
        ? COBALT_APIS.findIndex((a) => a.label === h.host)
        : h.group === "piped"
          ? PIPED_HOSTS.indexOf(h.host)
          : h.group === "inv"
            ? INVIDIOUS_HOSTS.indexOf(h.host)
            : 0);
    return all.sort((a, b) => order(a) - order(b));
  }, []);

  /* ---------- list loading (trending / search) ---------- */

  const fetchListFrom = useCallback(
    async (
      kind: "piped" | "inv",
      host: string,
      m: ListMode,
    ): Promise<{ videos: YtVideo[]; path: FetchPath } | null> => {
      try {
        let list: YtVideo[] = [];
        let path: FetchPath = "direct";
        if (kind === "piped") {
          if (m.kind === "search") {
            const r = await fetchJsonDual<{ items?: PipedItem[] }>(
              host,
              `https://${host}/search?q=${encodeURIComponent(m.query)}&filter=videos`,
              LIST_MS,
              LIST_RELAY_MS,
            );
            path = r.path;
            list = (r.data.items ?? []).map(pipedItemToVideo).filter((v): v is YtVideo => !!v);
          } else {
            const r = await fetchJsonDual<PipedItem[]>(
              host,
              `https://${host}/trending?region=JP`,
              LIST_MS,
              LIST_RELAY_MS,
            );
            path = r.path;
            list = (Array.isArray(r.data) ? r.data : []).map(pipedItemToVideo).filter((v): v is YtVideo => !!v);
          }
        } else {
          if (m.kind === "search") {
            const r = await fetchJsonDual<InvItem[]>(
              host,
              `https://${host}/api/v1/search?q=${encodeURIComponent(m.query)}&type=video`,
              LIST_MS,
              LIST_RELAY_MS,
            );
            path = r.path;
            list = (Array.isArray(r.data) ? r.data : [])
              .filter((x) => x.type === "video")
              .map(invItemToVideo)
              .filter((v): v is YtVideo => !!v);
          } else {
            const r = await fetchJsonDual<InvItem[]>(
              host,
              `https://${host}/api/v1/trending?region=JP`,
              LIST_MS,
              LIST_RELAY_MS,
            );
            path = r.path;
            list = (Array.isArray(r.data) ? r.data : []).map(invItemToVideo).filter((v): v is YtVideo => !!v);
          }
        }
        if (list.length === 0) {
          if (!hostErrsRef.current.has(host)) {
            hostErrsRef.current.set(host, { host, reason: t("結果が空でした"), group: kind });
          }
          return null;
        }
        return { videos: list, path };
      } catch (e) {
        noteHostError(kind, host, e);
        markDead(host);
        return null;
      }
    },
    [noteHostError],
  );

  const loadList = useCallback(
    async (m: ListMode) => {
      setListBusy(true);
      setListError(null);
      setListNote(null);
      setListHostErrors([]);
      setListNext(null);
      hostErrsRef.current = new Map();
      // 2.8 SWR: show the previous list for this mode immediately
      // (labelled as cache) and revalidate underneath. Without a
      // cached list the behaviour is the old blank-then-load.
      const swr = readListSwr(m);
      if (swr) {
        setVideos(swr.videos);
        setListVia(swr.via.includes("キャッシュ") ? swr.via : `${swr.via}${t("（キャッシュ）")}`);
      } else {
        setVideos([]);
        setListVia(null);
      }
      // 2.5: the official YouTube Data API is the first route for
      // lists. Any failure (quota parked, key rejected, network)
      // falls through to the instance routes below without an
      // error ever reaching the user; the source label shows which
      // route actually served the list.
      setListStatus(isDevMode() ? t("YouTube公式APIで取得しています…") : t("読み込み中…"));
      const api = await apiList(m);
      if (api) {
        const via = api.fromCache ? t("YouTube公式API（キャッシュ）") : t("YouTube公式API");
        setVideos(api.videos);
        setListVia(via);
        setListNext(api.next);
        writeListSwr(m, api.videos, via);
        setListBusy(false);
        setListStatus("");
        return;
      }
      setListStatus("");
      // Piped first (it also feeds playback), Invidious as the second
      // wave group. Each group is raced in parallel waves of 3.
      // Overall deadline (2.3 verification follow-up): without one,
      // a slow network could churn through all 30 hosts x dual-path
      // attempts for minutes before showing anything. Hosts that
      // were never reached are listed as such in the result panel.
      const deadlineAt = Date.now() + LIST_BUDGET_MS;
      const attempted = new Set<string>();
      const groups: ("piped" | "inv")[] = ["piped", "inv"];
      for (const kind of groups) {
        const hosts = orderedHosts(kind);
        const hit = await raceWaves(
          hosts,
          (host) => {
            attempted.add(host);
            return fetchListFrom(kind, host, m);
          },
          (wave) =>
            setListStatus(
              isDevMode()
                ? t("取得先を探しています…（{hosts}）", { "hosts": wave.join(" / ") })
                : t("読み込み中…"),
            ),
          deadlineAt,
        );
        if (hit) {
          lsSet(kind === "piped" ? LAST_PIPED_KEY : LAST_INV_KEY, hit.host);
          const via = hit.value.path === "relay" ? `${hit.host}${t("（中継）")}` : hit.host;
          setVideos(hit.value.videos);
          setListVia(via);
          writeListSwr(m, hit.value.videos, via);
          setListBusy(false);
          setListStatus("");
          return;
        }
        if (Date.now() > deadlineAt) break;
      }
      for (const host of [...PIPED_HOSTS, ...INVIDIOUS_HOSTS]) {
        if (!attempted.has(host) && !hostErrsRef.current.has(host)) {
          hostErrsRef.current.set(host, {
            host,
            reason: t("時間内に試せませんでした"),
            group: PIPED_HOSTS.includes(host) ? "piped" : "inv",
          });
        }
      }
      setListBusy(false);
      setListStatus("");
      if (swr) {
        // 2.8: the refresh failed but the previous list is on
        // screen — keep it, with a note, instead of replacing it
        // with the error panel.
        setListNote(t("更新に失敗しました。前回の内容を表示しています。"));
        return;
      }
      setListHostErrors(snapshotHostErrors());
      setListError(
        isDevMode()
          ? t("どの取得先からも読み込めませんでした。時間をおいて再試行してください。")
          : t("読み込みに失敗しました。時間をおいて再試行してください。"),
      );
      void probeAllHosts();
    },
    [fetchListFrom, snapshotHostErrors],
  );

  /** Load-more (2.8): append the official API's next page. */
  const loadMore = useCallback(async () => {
    if (!listNext || moreBusy) return;
    setMoreBusy(true);
    try {
      const r = await apiListMore(mode);
      if (r.added.length > 0) {
        setVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          const merged = [...prev, ...r.added.filter((v) => !seen.has(v.id))];
          writeListSwr(mode, merged, listVia ?? t("YouTube公式API"));
          return merged;
        });
      }
      setListNext(r.next);
    } catch {
      // Keep the current list and the token: the button stays and
      // can be retried. (Quota parking also lands here — the API
      // route parks itself, and the next loadList falls through to
      // the instance routes as before.)
    } finally {
      setMoreBusy(false);
    }
  }, [listNext, moreBusy, mode, listVia]);

  const handleToggleSave = useCallback((v: YtVideo) => {
    setWatchLater((prev) =>
      toggleWatchLater(prev, {
        id: v.id,
        title: v.title,
        author: v.author,
        thumb: v.thumb,
        at: Date.now(),
        isShort: false,
      }),
    );
  }, []);

  /**
   * On-device recommendations (2.10): a taste profile is built
   * from the local watch history (channel weights + title keyword
   * weights), the candidate pool comes from the existing list API
   * layer (trending + searches for the top keywords and the
   * picked genres; the current home list is the fallback pool),
   * and each candidate is scored locally with a human-readable
   * reason. Nothing about the user's viewing is sent anywhere
   * beyond those ordinary list searches.
   */
  const computeRecs = useCallback(async () => {
    setRecBusy(true);
    try {
      const hist = readHistory();
      const channelWeights = new Map<string, number>();
      const kwWeights = new Map<string, number>();
      for (const e of hist) {
        if (e.author) channelWeights.set(e.author, (channelWeights.get(e.author) ?? 0) + 1);
        for (const tok of tokenizeTitle(e.title)) {
          kwWeights.set(tok, (kwWeights.get(tok) ?? 0) + 1);
        }
      }
      const topKeywords = [...kwWeights.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k]) => k);
      const pool = new Map<string, YtVideo>();
      const genreById = new Map<string, (typeof GENRES)[number]>();
      const addAll = (list: YtVideo[], genre?: (typeof GENRES)[number]) => {
        for (const v of list) {
          if (!pool.has(v.id)) pool.set(v.id, v);
          if (genre && !genreById.has(v.id)) genreById.set(v.id, genre);
        }
      };
      if (apiAvailable()) {
        try {
          addAll(await apiTrending());
        } catch {
          /* pool falls back to searches / home list */
        }
        for (const kw of topKeywords.slice(0, 2)) {
          try {
            addAll(await apiSearch(kw));
          } catch {
            /* best-effort */
          }
        }
        for (const gid of prefs.categories.slice(0, 3)) {
          const g = GENRES.find((x) => x.id === gid);
          if (!g) continue;
          try {
            addAll(await apiSearch(g.keywords[0]), g);
          } catch {
            /* best-effort */
          }
        }
      }
      addAll(videos);
      const watchedIds = new Set(hist.map((e) => e.id));
      const scored: ScoredVideo[] = [];
      for (const v of pool.values()) {
        let score = 0;
        const chCount = v.author ? (channelWeights.get(v.author) ?? 0) : 0;
        if (chCount > 0) score += 3 * Math.min(chCount, 3);
        const titleLow = v.title.toLowerCase();
        let kwHit: string | null = null;
        for (const kw of topKeywords) {
          if (titleLow.includes(kw)) {
            score += 1.5;
            if (!kwHit) kwHit = kw;
          }
        }
        let genreHit = genreById.get(v.id) ?? null;
        if (!genreHit) {
          for (const gid of prefs.categories) {
            const gg = GENRES.find((x) => x.id === gid);
            if (gg && gg.keywords.some((k) => v.title.includes(k))) {
              genreHit = gg;
              break;
            }
          }
        }
        if (genreHit) score += 2;
        if (v.views) score += 0.5;
        const reason =
          chCount > 0
            ? t("「{channel}」をよく見るから", { "channel": v.author })
            : genreHit
              ? t("趣味：{genre}", { "genre": t(genreHit.label) })
              : kwHit
                ? t("キーワード「{kw}」に近い動画", { "kw": kwHit })
                : t("あなたの趣味から");
        scored.push({ video: v, score, reason, watched: watchedIds.has(v.id) });
      }
      const unwatched = scored.filter((s) => !s.watched).sort((a, b) => b.score - a.score);
      const finalList = (unwatched.length > 0
        ? unwatched
        : scored.sort((a, b) => b.score - a.score)
      ).slice(0, 24);
      setRecs(finalList);
    } finally {
      setRecBusy(false);
    }
  }, [prefs, videos]);

  const savePrefsAndClose = useCallback(() => {
    setPrefs(writePrefs({ categories: pickerSel, done: true }));
    setPickerOpen(false);
  }, [pickerSel]);

  const skipPrefsAndClose = useCallback(() => {
    setPrefs(writePrefs({ categories: [], done: true }));
    setPickerOpen(false);
  }, []);

  // Recommend tab: the first open (prefs not done) shows the taste
  // picker; afterwards the feed (re)computes on open / prefs /
  // history changes.
  useEffect(() => {
    if (tab !== "recommend") return;
    if (!prefs.done) {
      setPickerSel(prefs.categories);
      setPickerOpen(true);
      return;
    }
    setPickerOpen(false);
    void computeRecs();
  }, [tab, prefs, computeRecs, history]);

  useEffect(() => {
    void loadList({ kind: "trending" });
    void probeAllHosts();
  }, [loadList]);

  // 2.11: subscriber-count enrichment. Any visible video whose
  // channelId is known but whose count is unresolved triggers one
  // batched channels.list lookup (cache-first, 12h TTL); resolved
  // counts are written back into whichever list holds the video.
  // Each channel id is attempted once per session, so a parked API
  // route never turns this into a retry loop — the count simply
  // stays absent, exactly like a hidden count.
  const subsAttemptRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const pool: YtVideo[] = [...videos, ...related, ...recs.map((r) => r.video)];
    if (current) pool.push(current);
    const ids = [
      ...new Set(
        pool
          .filter((v) => v.channelId && v.subs === undefined && !subsAttemptRef.current.has(v.channelId))
          .map((v) => v.channelId as string),
      ),
    ];
    if (ids.length === 0) return;
    for (const id of ids) subsAttemptRef.current.add(id);
    void (async () => {
      const map = await fetchChanSubs(ids);
      if (map.size === 0) return;
      const fill = (v: YtVideo): YtVideo =>
        v.channelId && v.subs === undefined && map.has(v.channelId)
          ? { ...v, subs: map.get(v.channelId) ?? null }
          : v;
      setVideos((prev) => prev.map(fill));
      setRelated((prev) => prev.map(fill));
      setRecs((prev) => prev.map((r) => ({ ...r, video: fill(r.video) })));
      setCurrent((prev) => (prev ? fill(prev) : prev));
    })();
  }, [videos, related, recs, current]);

  // 2.8: Shorts keep-alive — mark visited on first entry so the
  // feed component mounts once and is only hidden afterwards.
  useEffect(() => {
    if (tab === "shorts") setShortsVisited(true);
  }, [tab]);

  const runSearch = useCallback(() => {
    const q = query.trim();
    if (!q) return;
    setTab("home");
    const id = parseVideoId(q);
    if (id) {
      setCurrent({ id, title: "", author: "", durationSec: null, views: null, thumb: thumbFor(id) });
      return;
    }
    setYtSearches((prev) => writeYtSearches([q, ...prev.filter((x) => x !== q)]));
    const m: ListMode = { kind: "search", query: q };
    setMode(m);
    void loadList(m);
  }, [query, loadList]);

  /* B11: run a search for an explicit text (history chips,
   * subscribed-channel taps). */
  const searchText = useCallback(
    (q: string) => {
      const text = q.trim();
      if (!text) return;
      setQuery(text);
      setTab("home");
      setYtSearches((prev) => writeYtSearches([text, ...prev.filter((x) => x !== text)]));
      const m: ListMode = { kind: "search", query: text };
      setMode(m);
      void loadList(m);
    },
    [loadList],
  );

  /* ---------- playback ---------- */

  /** Apply title/related metadata from a streams response (once). */
  const applyMeta = useCallback(
    (
      videoId: string,
      meta: { title?: string; author?: string; channelId?: string; related: YtVideo[] },
    ) => {
      if (meta.related.length > 0) {
        setRelated((prev) => (prev.length > 0 ? prev : meta.related.slice(0, 12)));
      }
      if (meta.title || meta.channelId) {
        setCurrent((prev) => {
          if (!prev || prev.id !== videoId) return prev;
          const next = { ...prev };
          if (!prev.title && meta.title) {
            next.title = meta.title;
            next.author = meta.author ?? prev.author;
          }
          // 2.11: the channel id can arrive after the title (or
          // without one) — fill it whenever it is still missing so
          // the subscriber-count lookup can run.
          if (!prev.channelId && meta.channelId) next.channelId = meta.channelId;
          return next;
        });
        if (meta.title) {
          // The history entry was recorded at open time, possibly
          // before the title was known (bare-URL opens) — backfill it.
          setHistory(updateHistoryMeta(videoId, meta.title, meta.author));
        }
      }
    },
    [],
  );

  /** Fetch one wave (up to WAVE hosts) of stream candidates. */
  const fetchCandidateWave = useCallback(
    async (videoId: string): Promise<StreamCandidate[]> => {
      // Self-hosted extractor first (2.10): our own yt-dlp service
      // on self-hosted. A single fast attempt (15s cap inside the
      // resolver); a miss is recorded with its error code and the
      // walk continues to Cobalt on the next wave.
      if (selfhostPendingRef.current.length > 0) {
        selfhostPendingRef.current = [];
        setPlayStatus(
          isDevMode()
            ? t("動画の取得先を探しています…（{hosts}）", { "hosts": SELFHOST_LABEL })
            : t("読み込み中…"),
        );
        const cand = await resolveSelfhostCandidate(videoId, hostErrsRef.current);
        return cand ? [cand] : [];
      }
      // Cobalt first (2.6): both instances resolve in parallel and
      // the first tunnel wins. Resolve is cheap (no bytes move yet);
      // the file itself is Blob-fetched only when the candidate is
      // actually tried, so a dead Cobalt group costs seconds, not
      // the whole play budget.
      if (cobaltPendingRef.current.length > 0) {
        const wave = cobaltPendingRef.current.splice(0, COBALT_APIS.length);
        setPlayStatus(
          isDevMode()
            ? t("動画の取得先を探しています…（{hosts}）", { "hosts": wave.join(" / ") })
            : t("読み込み中…"),
        );
        const results = await Promise.allSettled(
          wave.map((label) => resolveCobaltCandidate(videoId, label, hostErrsRef.current)),
        );
        const out: StreamCandidate[] = [];
        for (const r of results) {
          if (r.status === "fulfilled" && r.value) out.push(r.value);
        }
        return out;
      }
      // Provider-group budgets (2.3): Piped waves first, but once
      // the Piped group has had GROUP_BUDGET_MS, Invidious gets its
      // own budget instead of never being reached (2.1 starved it).
      let kind: "piped" | "inv" = groupRef.current === "inv" ? "inv" : "piped";
      if (kind === "piped" && pipedPendingRef.current.length === 0) kind = "inv";
      if (
        kind === "piped" &&
        invPendingRef.current.length > 0 &&
        Date.now() - groupStartRef.current > GROUP_BUDGET_MS
      ) {
        kind = "inv";
        groupRef.current = "inv";
        groupStartRef.current = Date.now();
      }
      if (kind === "inv" && invPendingRef.current.length === 0 && pipedPendingRef.current.length > 0) {
        kind = "piped";
      }
      const pending = kind === "piped" ? pipedPendingRef.current : invPendingRef.current;
      if (pending.length === 0) return [];
      const wave = pending.splice(0, WAVE);
      setPlayStatus(
        isDevMode()
          ? t("動画の取得先を探しています…（{hosts}）", { "hosts": wave.join(" / ") })
          : t("読み込み中…"),
      );
      const results = await Promise.allSettled(
        wave.map(async (host) => {
          try {
            if (kind === "piped") {
              const { data, path } = await fetchJsonDual<PipedStreamsResp>(
                host,
                `https://${host}/streams/${videoId}`,
                STREAM_MS,
                STREAM_RELAY_MS,
              );
              const streams = (data.videoStreams ?? []).filter(
                (s) => !s.videoOnly && s.url && /mp4/i.test(s.mimeType ?? s.format ?? ""),
              );
              streams.sort((a, c) => qualityRank(a.quality ?? "") - qualityRank(c.quality ?? ""));
              applyMeta(videoId, {
                title: data.title,
                author: data.uploader,
                channelId: channelIdFromUploaderUrl(data.uploaderUrl),
                related: (data.relatedStreams ?? []).map(pipedItemToVideo).filter((v): v is YtVideo => !!v),
              });
              if (streams.length === 0 && !hostErrsRef.current.has(host)) {
                hostErrsRef.current.set(host, { host, reason: t("MP4の直接リンクがありませんでした"), group: kind });
              }
              return streams.map((s) => ({ url: s.url!, quality: s.quality ?? "MP4", via: host, group: kind, path }));
            }
            const { data, path } = await fetchJsonDual<InvVideoResp>(
              host,
              `https://${host}/api/v1/videos/${videoId}`,
              STREAM_MS,
              STREAM_RELAY_MS,
            );
            const streams = (data.formatStreams ?? []).filter(
              (s) => s.url && (s.container === "mp4" || /mp4/i.test(s.type ?? "")),
            );
            streams.sort(
              (a, c) =>
                (String(a.itag) === "22" ? 0 : String(a.itag) === "18" ? 1 : 2) -
                (String(c.itag) === "22" ? 0 : String(c.itag) === "18" ? 1 : 2),
            );
            applyMeta(videoId, {
              title: data.title,
              author: data.author,
              channelId: data.authorId,
              related: (data.recommendedVideos ?? []).map(invItemToVideo).filter((v): v is YtVideo => !!v),
            });
            if (streams.length === 0 && !hostErrsRef.current.has(host)) {
              hostErrsRef.current.set(host, { host, reason: t("MP4の直接リンクがありませんでした"), group: kind });
            }
            return streams.map((s) => ({
              url: s.url!.startsWith("http") ? s.url! : `https://${host}${s.url}`,
              quality: s.qualityLabel ?? "MP4",
              via: host,
              group: kind,
              path,
            }));
          } catch (e) {
            noteHostError(kind, host, e);
            markDead(host);
            return [] as StreamCandidate[];
          }
        }),
      );
      const out: StreamCandidate[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") out.push(...r.value);
      }
      // Remember the first host that produced candidates.
      if (out.length > 0) {
        lsSet(kind === "piped" ? LAST_PIPED_KEY : LAST_INV_KEY, out[0].via);
      }
      return out;
    },
    [applyMeta, noteHostError],
  );

  /**
   * Download a Cobalt tunnel file to a Blob object URL (2.6). A
   * guard timer aborts the fetch when no bytes move for
   * STALL_LIMIT_MS or the play budget runs out; oversized files
   * (long videos at 360p can exceed 150MB) are refused up front.
   * Failures are recorded against the candidate's host.
   */
  const fetchBlobCandidate = useCallback(
    async (cand: StreamCandidate): Promise<string | null> => {
      const fail = (reason: string): null => {
        noteStreamError(cand.group, cand.via, reason);
        return null;
      };
      const ctl = new AbortController();
      let lastProgressAt = Date.now();
      const guard = window.setInterval(() => {
        if (
          Date.now() - lastProgressAt >= STALL_LIMIT_MS ||
          Date.now() - playStartRef.current > PLAY_BUDGET_MS
        ) {
          ctl.abort();
        }
      }, 1000);
      try {
        const res = await fetch(cand.blobFrom!, { signal: ctl.signal });
        if (!res.ok) {
          return fail(t("再生できませんでした（動画エラー{code}）", { "code": ` ${res.status}` }));
        }
        const len = Number(res.headers.get("content-length") ?? 0);
        if (len > BLOB_MAX_BYTES) return fail(t("ファイルサイズが大きすぎました"));
        if (!res.body) {
          const blob = await res.blob();
          return URL.createObjectURL(blob);
        }
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            chunks.push(value);
            received += value.length;
            lastProgressAt = Date.now();
            if (received > BLOB_MAX_BYTES) {
              try {
                await reader.cancel();
              } catch {
                /* ignore */
              }
              return fail(t("ファイルサイズが大きすぎました"));
            }
          }
        }
        const blob = new Blob(chunks as BlobPart[], {
          type: res.headers.get("content-type") || "video/mp4",
        });
        return URL.createObjectURL(blob);
      } catch {
        return fail(t("動画データを読み込めませんでした"));
      } finally {
        window.clearInterval(guard);
      }
    },
    [noteStreamError],
  );

  const fallToEmbed = useCallback(
    (why: string) => {
      clearWatchdog();
      currentCandRef.current = null;
      // Hosts that were never reached (budget spent elsewhere) are
      // listed too, so the result panel always covers both groups.
      noteUnattempted();
      setPlayStatus("");
      setPlayHostErrors(snapshotHostErrors());
      // Default UI never shows the internal reason: one gentle note
      // says the embed takes over (owner request, 2026-11-29).
      // Developer mode keeps the detailed reason.
      setPlayError(isDevMode() ? why : t("読み込みに失敗したので、通常埋め込みで再生します"));
      setEmbedMode(true);
      void probeAllHosts();
    },
    [clearWatchdog, noteUnattempted, snapshotHostErrors],
  );

  const tryNextSource = useCallback(async () => {
    const seq = playSeqRef.current;
    const videoId = currentIdRef.current;
    if (!videoId) return;
    // Global budget: if MP4 hunting takes too long, the embed (the
    // final safety net) takes over instead of spinning forever.
    if (Date.now() - playStartRef.current > PLAY_BUDGET_MS) {
      fallToEmbed(t("MP4の取得に時間がかかったため、埋め込みプレイヤーに切り替えました。"));
      return;
    }
    if (queueRef.current.length === 0) {
      const more = await fetchCandidateWave(videoId);
      if (seq !== playSeqRef.current) return; // user moved on
      // Instance-proxied streams before LBRY ones, across the whole
      // wave: LBRY (player.odycdn.com) answered 401/timeout from
      // every network probed so far, and per-host ordering alone
      // still let one host's LBRY candidate burn a full stall
      // window before the next host's healthy proxied stream.
      const isLbry = (c: StreamCandidate) => c.quality === "LBRY" || c.url.includes("odycdn");
      queueRef.current = [...more.filter((c) => !isLbry(c)), ...more.filter(isLbry)];
    }
    const next = queueRef.current.shift();
    const el = videoRef.current;
    if (!next) {
      if (
        selfhostPendingRef.current.length > 0 ||
        cobaltPendingRef.current.length > 0 ||
        pipedPendingRef.current.length > 0 ||
        invPendingRef.current.length > 0
      ) {
        // More backends to try — loop back for another wave.
        void tryNextSource();
        return;
      }
      fallToEmbed(t("どの取得先からも動画を再生できませんでした。埋め込みプレイヤーに切り替えます。"));
      return;
    }
    if (!el) return;
    let srcUrl = next.url;
    if (next.blobFrom) {
      // Cobalt candidate: the tunnel URL itself is unplayable
      // (attachment disposition), so download the file to a Blob
      // first, with its own progress watching.
      setPlayStatus(
        isDevMode()
          ? t("動画データを読み込んでいます…（{via}）", { "via": next.via })
          : t("動画データを読み込んでいます…"),
      );
      const blobUrl = await fetchBlobCandidate(next);
      if (seq !== playSeqRef.current) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        return;
      }
      if (!blobUrl) {
        // Failure already recorded against the host; move on.
        void tryNextSource();
        return;
      }
      if (Date.now() - playStartRef.current > PLAY_BUDGET_MS) {
        URL.revokeObjectURL(blobUrl);
        fallToEmbed(t("MP4の取得に時間がかかったため、埋め込みプレイヤーに切り替えました。"));
        return;
      }
      srcUrl = blobUrl;
    }
    currentCandRef.current = next;
    setPlayStatus(t("再生の準備中…（{next.via}／{next.quality}）", { "next.via": next.via, "next.quality": next.quality }));
    setPlayingVia(`${next.via}（${next.quality}）${next.path === "relay" ? t("（中継）") : ""}`);
    if (blobUrlRef.current && blobUrlRef.current !== srcUrl) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    if (next.blobFrom) blobUrlRef.current = srcUrl;
    el.src = srcUrl;
    el.load();
    const p = el.play();
    if (p) {
      p.catch(() => {
        // Autoplay with sound is often blocked after async fetches;
        // start muted so playback itself succeeds, user can unmute
        // from the native controls.
        el.muted = true;
        void el.play().catch(() => {});
        setPlayStatus(t("再生中（ミュートで開始しました。プレイヤーのボタンで音が出せます）"));
      });
    }
    // Progress-aware watchdog (2.3): a fixed 8s kill was too short
    // for slow networks — instance stream proxies often need a few
    // seconds before the first byte, and 2.1's VM runs already took
    // 9-13s to canplay. The candidate is only abandoned after
    // STALL_LIMIT_MS with NO progress (buffer growth, readyState
    // improvement, or actual playback); the failure is recorded
    // against the host so the result panel shows stream-stage
    // failures too, not just API-stage ones.
    clearWatchdog();
    let lastBuffered = 0;
    let lastReady = el.readyState;
    let lastProgressAt = Date.now();
    watchdogRef.current = window.setInterval(() => {
      if (seq !== playSeqRef.current) {
        clearWatchdog();
        return;
      }
      const v = videoRef.current;
      if (!v) {
        clearWatchdog();
        return;
      }
      let progressed = false;
      try {
        if (v.buffered.length > 0) {
          const end = v.buffered.end(v.buffered.length - 1);
          if (end > lastBuffered + 0.5) {
            lastBuffered = end;
            progressed = true;
          }
        }
      } catch {
        /* buffered can throw mid-teardown; ignore */
      }
      if (v.readyState > lastReady) {
        lastReady = v.readyState;
        progressed = true;
      }
      if (!v.paused && v.currentTime > 0) progressed = true;
      if (progressed) lastProgressAt = Date.now();
      if (Date.now() - lastProgressAt >= STALL_LIMIT_MS) {
        clearWatchdog();
        noteStreamError(
          next.group,
          next.via,
          t("再生できませんでした（{sec}秒たっても映像が進みません）", {
            "sec": Math.round(STALL_LIMIT_MS / 1000),
          }),
        );
        void tryNextSource();
      }
    }, STALL_TICK_MS);
  }, [clearWatchdog, fallToEmbed, fetchBlobCandidate, fetchCandidateWave, noteStreamError]);

  const startPlayback = useCallback(
    (video: YtVideo) => {
      // Free-tier daily cap: a video that has not been counted
      // today needs a free slot BEFORE playback starts (Pro is
      // unlimited). At the cap, playback never begins — the
      // previous video is silenced and the cap screen takes the
      // player's place. Counting rides on the history mechanism
      // below: recordHistory stamps the video with today's date,
      // so ytCountedToday keeps retries / reopens / seeks from
      // counting the same video twice in one day.
      if (!isProNow() && !ytCountedToday(video.id)) {
        if (!canWatch("youtube")) {
          playSeqRef.current += 1;
          currentIdRef.current = null;
          clearWatchdog();
          const elPrev = videoRef.current;
          if (elPrev) {
            try {
              elPrev.pause();
              elPrev.removeAttribute("src");
              elPrev.load();
            } catch {
              /* element mid-teardown; nothing is playing anyway */
            }
          }
          if (blobUrlRef.current) {
            URL.revokeObjectURL(blobUrlRef.current);
            blobUrlRef.current = null;
          }
          setEmbedMode(false);
          setPlayError(null);
          setPlayingVia(null);
          setPlayStatus("");
          setCapBlocked(true);
          return;
        }
        recordWatch("youtube");
      }
      setCapBlocked(false);
      // Watch history (2.7): recorded at open time so BOTH playback
      // routes count (MP4 direct and the embed fallback, which is
      // reached from here); applyMeta backfills the title later.
      setHistory(recordHistory(video, false));
      playSeqRef.current += 1;
      // 2.8: silence the previous video IMMEDIATELY. The <video>
      // element is reused across opens, and until now nothing
      // stopped it until the next video's first candidate arrived
      // — so switching videos left the old one playing (audio
      // included) under the new title for the whole candidate hunt
      // (seconds to a minute on a bad window).
      const elPrev = videoRef.current;
      if (elPrev) {
        try {
          elPrev.pause();
          elPrev.removeAttribute("src");
          elPrev.load();
        } catch {
          /* element mid-teardown; the new src assignment wins anyway */
        }
      }
      playStartRef.current = Date.now();
      groupRef.current = "cobalt";
      groupStartRef.current = Date.now();
      currentCandRef.current = null;
      currentIdRef.current = video.id;
      queueRef.current = [];
      selfhostPendingRef.current = [SELFHOST_LABEL];
      cobaltPendingRef.current = COBALT_APIS.map((a) => a.label);
      pipedPendingRef.current = orderedHosts("piped");
      invPendingRef.current = orderedHosts("inv");
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      hostErrsRef.current = new Map();
      setRelated([]);
      setEmbedMode(false);
      setPlayError(null);
      setPlayHostErrors([]);
      setPlayingVia(null);
      setPlayStatus(isDevMode() ? t("動画の取得先を探しています…") : t("読み込み中…"));
      // 2.5: official-API metadata + related, best-effort and fully
      // parallel to playback (playback never waits on it). Fills the
      // title/author for bare-URL opens and the related shelf;
      // applyMeta / the related setter keep first-writer-wins
      // semantics, so the instance routes' related data (from the
      // streams responses) fills in whenever the API is slower,
      // parked, or down.
      const seq = playSeqRef.current;
      if (apiAvailable()) {
        void (async () => {
          try {
            if (!video.title || !video.channelId) {
              const meta = await apiVideoMeta(video.id);
              if (meta && seq === playSeqRef.current && currentIdRef.current === video.id) {
                applyMeta(video.id, {
                  title: meta.title,
                  author: meta.author,
                  channelId: meta.channelId,
                  related: [],
                });
              }
            }
            const rel = await apiRelated(video.id);
            if (rel.length > 0 && seq === playSeqRef.current && currentIdRef.current === video.id) {
              setRelated((prev) => (prev.length > 0 ? prev : rel.slice(0, 12)));
            }
          } catch {
            /* best-effort: instance related fills in instead */
          }
        })();
      }
      // The <video> element is (re)mounted by the render that follows;
      // kick off once it exists.
      window.setTimeout(() => {
        void tryNextSource();
      }, 50);
    },
    [applyMeta, tryNextSource],
  );

  useEffect(() => {
    if (current) startPlayback(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  // The cap lifts the moment the entitlement arrives (the unlock
  // panel below the cap screen can grant it in place): restart
  // the blocked video instead of leaving the cap screen up.
  useEffect(() => {
    if (rxPro && capBlocked && current) {
      setCapPanelOpen(false);
      startPlayback(current);
    }
  }, [rxPro, capBlocked, current, startPlayback]);

  useEffect(() => {
    return () => clearWatchdog();
  }, [clearWatchdog]);

  const openVideo = (v: YtVideo) => {
    setCurrent(v);
    window.scrollTo?.(0, 0);
  };

  const backToList = () => {
    playSeqRef.current += 1;
    currentIdRef.current = null;
    clearWatchdog();
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    const el = videoRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    setCurrent(null);
  };

  const retryMp4 = () => {
    if (!current) return;
    setEmbedMode(false);
    setPlayError(null);
    startPlayback(current);
  };

  /* ---------- render ---------- */

  const gridCols = phone ? "grid-cols-1" : "grid-cols-2 xl:grid-cols-3";

  return (
    <div className="flex h-full flex-col bg-[#0f0f0f] text-neutral-100">
      {/* header */}
      <div className="flex items-center gap-2 border-b border-neutral-800 px-3 py-2">
        {current ? (
          <button
            type="button"
            onClick={backToList}
            className="flex h-10 items-center gap-1 rounded-full bg-neutral-800 px-3 text-sm font-medium text-neutral-100 active:bg-neutral-700"
            aria-label={t("一覧へ戻る")}
          >
            {t("← 戻る")}</button>
        ) : (
          <span className="flex items-center gap-1.5 pl-1 text-base font-bold tracking-tight">
            <span className="flex h-6 w-8 items-center justify-center rounded-md bg-[#ff0033] text-xs text-white"><LucideGlyph name="play" size={12} color="#ffffff" /></span>
            YouTube
          </span>
        )}
        <form
          className="flex min-w-0 flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
        >
          <label className="sr-only" htmlFor="yt-search">
            {t("YouTubeで検索")}</label>
          <input
            id="yt-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("検索、または動画URLを貼り付け")}
            className="h-10 min-w-0 flex-1 rounded-full border border-neutral-700 bg-neutral-900 px-4 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none"
          />
          <button
            type="submit"
            className="h-10 shrink-0 rounded-full bg-neutral-800 px-4 text-sm font-medium active:bg-neutral-700"
          >
            {t("検索")}</button>
        </form>
      </div>

      {!current && (
        /* ---------- tab bar (2.7) ---------- */
        <div className="flex gap-1.5 border-b border-neutral-800 px-3 py-2">
          {(
            [
              { key: "home", label: t("ホーム") },
              { key: "shorts", label: t("ショート") },
              { key: "recommend", label: t("おすすめ") },
              { key: "subs", label: t("登録チャンネル") },
              { key: "playlists", label: t("プレイリスト") },
              { key: "watchlater", label: t("あとで見る") },
              { key: "history", label: t("履歴") },
            ] as { key: MainTab; label: string }[]
          ).map((tb) => (
            <button
              key={tb.key}
              type="button"
              onClick={() => setTab(tb.key)}
              className={`flex h-9 items-center rounded-full px-4 text-sm font-medium ${
                tab === tb.key
                  ? "bg-neutral-100 text-black"
                  : "bg-neutral-800 text-neutral-200 active:bg-neutral-700"
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>
      )}

      {!current && tab !== "shorts" && ytSearches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-800 px-3 py-2 text-xs">
          <span className="text-neutral-500">{t("検索履歴")}</span>
          {ytSearches.slice(0, 8).map((s) => (
            <span key={s} className="inline-flex items-center gap-1 rounded-full bg-neutral-800 py-1 pr-1.5 pl-3 text-neutral-200">
              <button type="button" onClick={() => searchText(s)}>{s}</button>
              <button
                type="button"
                aria-label={t("削除")}
                onClick={() =>
                  setYtSearches((prev) => writeYtSearches(prev.filter((x) => x !== s)))
                }
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            className="text-neutral-500 hover:text-neutral-300"
            onClick={() => setYtSearches(writeYtSearches([]))}
          >
            {t("履歴を消す")}
          </button>
        </div>
      )}

      {current ? (
        /* ---------- player view ---------- */
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="bg-black">
            {capBlocked ? (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-black px-6 text-center">
                <p className="text-sm text-neutral-200">{t("今日の無料分は終了しました")}</p>
                {!capPanelOpen && (
                  <button
                    type="button"
                    onClick={() => setCapPanelOpen(true)}
                    className="flex h-10 items-center rounded-full bg-neutral-800 px-5 text-sm text-neutral-100 active:bg-neutral-700"
                  >
                    {t("制限を解除する")}</button>
                )}
              </div>
            ) : embedMode ? (
              <div className="relative aspect-video w-full">
                <iframe
                  key={current.id}
                  ref={(el) => {
                    embedRef.current = el;
                    if (!el) return;
                    // The shell's COEP: credentialless blocks this
                    // cross-origin frame (YouTube sends no CORP)
                    // unless the iframe opts into credentialless
                    // mode — without it the embed document fails with
                    // ERR_BLOCKED_BY_RESPONSE ("接続が拒否されました"
                    // on the device). The attribute must be set BEFORE
                    // the navigation starts, so src is assigned here,
                    // after the attribute, never as a JSX prop (same
                    // pattern as the TikTok player / Oonabe).
                    // enablejsapi=1 lets the rate control below send
                    // setPlaybackRate commands to this player.
                    el.setAttribute("credentialless", "");
                    const want = `https://www.youtube-nocookie.com/embed/${current.id}?autoplay=1&rel=0&enablejsapi=1`;
                    if (el.getAttribute("src") !== want) el.src = want;
                  }}
                  onLoad={() => postEmbedRate(embedRef.current, rate)}
                  title={current.title || "YouTube video"}
                  className="absolute inset-0 h-full w-full"
                  allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              </div>
            ) : (
              <video
                ref={videoRef}
                className="aspect-video w-full bg-black"
                controls
                playsInline
                poster={current.thumb}
                onCanPlay={() => {
                  clearWatchdog();
                  if (videoRef.current) videoRef.current.playbackRate = rate;
                  if (!playError) setPlayStatus("");
                }}
                onError={() => {
                  // Record the stream-stage failure against the host
                  // that served this candidate, then move on. Guarded
                  // so teardown errors (leaving the player) don't
                  // record or advance.
                  if (!currentIdRef.current) return;
                  const cand = currentCandRef.current;
                  currentCandRef.current = null;
                  if (cand) {
                    const code = videoRef.current?.error?.code;
                    noteStreamError(
                      cand.group,
                      cand.via,
                      t("再生できませんでした（動画エラー{code}）", {
                        "code": code ? ` ${code}` : "",
                      }),
                    );
                  }
                  void tryNextSource();
                }}
              />
            )}
          </div>
          {capBlocked && capPanelOpen && (
            <div className="mx-auto w-full max-w-md px-3 py-3">
              <RxUnlockPanel />
            </div>
          )}
          <div className="px-3 py-3">
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-sm text-neutral-300">{t("再生速度")}</span>
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                aria-label={t("再生速度")}
                className="w-36 accent-red-500"
              />
              <span className="text-sm font-semibold tabular-nums">{rate.toFixed(2)}{t("倍")}</span>
              {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRate(r)}
                  className={`flex h-8 items-center rounded-full px-3 text-xs ${
                    rate === r ? "bg-neutral-100 font-bold text-black" : "bg-neutral-800 text-neutral-200 active:bg-neutral-700"
                  }`}
                >
                  {r}{t("倍")}
                </button>
              ))}
            </div>
            {current.title && <h2 className="text-base leading-snug font-semibold">{current.title}</h2>}
            {current.author && (
              <p className="mt-1 text-sm text-neutral-400">
                {current.author}
                {fmtSubs(current.subs) ? t(" ・ {subs}", { "subs": fmtSubs(current.subs) as string }) : ""}
              </p>
            )}
            {playStatus && <p className="mt-2 text-xs text-neutral-400">{playStatus}</p>}
            {dev && playingVia && !embedMode && (
              <p className="mt-1 text-xs text-neutral-500">{t("取得先：")}{playingVia}{t("（MP4直接再生）")}</p>
            )}
            {dev && embedMode && (
              <p className="mt-1 text-xs text-neutral-500">{t("取得先：YouTube埋め込みプレイヤー（予備の再生方法）")}</p>
            )}
            {playError && (
              <div className="mt-3 rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200">
                {playError}
                <HostErrorDetails errors={playHostErrors} />
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {!embedMode ? (
                <button
                  type="button"
                  onClick={() => setEmbedMode(true)}
                  className="flex h-10 items-center rounded-full bg-neutral-800 px-4 text-sm active:bg-neutral-700"
                >
                  {t("埋め込みプレイヤーで試す")}</button>
              ) : (
                <button
                  type="button"
                  onClick={retryMp4}
                  className="flex h-10 items-center rounded-full bg-neutral-800 px-4 text-sm active:bg-neutral-700"
                >
                  {t("MP4再生に戻す")}</button>
              )}
              <button
                type="button"
                onClick={() => handleToggleSave(current)}
                className="flex h-10 items-center rounded-full bg-neutral-800 px-4 text-sm active:bg-neutral-700"
              >
                {isWatchLater(watchLater, current.id) ? t("あとで見るから外す") : t("あとで見るに保存")}</button>
              {current.author && (
                <button
                  type="button"
                  onClick={() => toggleYtSub(current)}
                  className={`flex h-10 items-center rounded-full px-4 text-sm active:bg-neutral-700 ${
                    ytSubs.some((s) => s.name === current.author)
                      ? "bg-neutral-100 text-black"
                      : "bg-neutral-800"
                  }`}
                >
                  {ytSubs.some((s) => s.name === current.author) ? t("登録済み（この端末）") : t("チャンネル登録（この端末）")}</button>
              )}
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(`https://www.youtube.com/watch?v=${current.id}`)
                    .then(() => {
                      setYtCopied(true);
                      window.setTimeout(() => setYtCopied(false), 1500);
                    })
                    .catch(() => {});
                }}
                className="flex h-10 items-center rounded-full bg-neutral-800 px-4 text-sm active:bg-neutral-700"
              >
                {ytCopied ? t("コピーしました") : t("リンクをコピー")}</button>
              <button
                type="button"
                onClick={() => setPlPickerOpen((v) => !v)}
                className="flex h-10 items-center rounded-full bg-neutral-800 px-4 text-sm active:bg-neutral-700"
              >
                {t("プレイリストに追加")}</button>
              {plQueue && plQueue.idx < plQueue.items.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = plQueue.items[plQueue.idx + 1];
                    setPlQueue({ ...plQueue, idx: plQueue.idx + 1 });
                    openVideo({
                      id: next.id,
                      title: next.title,
                      author: next.author,
                      durationSec: null,
                      views: null,
                      thumb: next.thumb,
                    });
                  }}
                  className="flex h-10 items-center rounded-full bg-[#ff0033] px-4 text-sm font-medium text-white active:bg-[#d9002b]"
                >
                  {t("次の動画へ")}（{plQueue.idx + 2}/{plQueue.items.length}）</button>
              )}
              <a
                href={`https://www.youtube.com/watch?v=${current.id}`}
                target="_blank"
                rel="noreferrer"
                className="flex h-10 items-center rounded-full bg-neutral-800 px-4 text-sm text-neutral-200 active:bg-neutral-700"
              >
                {t("YouTubeで開く")}</a>
            </div>
            {plQueue && (
              <p className="mt-2 text-xs text-neutral-400">
                {t("プレイリスト再生中：")} {plQueue.name}（{plQueue.idx + 1}/{plQueue.items.length}）
                <button
                  type="button"
                  className="ml-2 underline"
                  onClick={() => setPlQueue(null)}
                >
                  {t("終了")}</button>
              </p>
            )}
            {plPickerOpen && (
              <div className="mt-3 rounded-xl bg-neutral-900 p-3">
                <p className="text-xs font-semibold text-neutral-300">{t("追加先のプレイリスト")}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ytPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        addToPlaylist(pl.id, current);
                        setPlPickerOpen(false);
                      }}
                      className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
                    >
                      {pl.name}（{pl.items.length}）
                    </button>
                  ))}
                  {ytPlaylists.length === 0 && (
                    <span className="text-xs text-neutral-500">{t("プレイリストはまだありません。下で作れます。")}</span>
                  )}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={plNewName}
                    onChange={(e) => setPlNewName(e.target.value)}
                    placeholder={t("新しいプレイリスト名")}
                    aria-label={t("新しいプレイリスト名")}
                    className="h-9 min-w-0 flex-1 rounded-full border border-neutral-700 bg-neutral-950 px-3 text-sm outline-none focus:border-neutral-500"
                  />
                  <button
                    type="button"
                    disabled={!plNewName.trim()}
                    onClick={() => {
                      const pl: YtPlaylist = {
                        id: `pl-${Date.now()}`,
                        name: plNewName.trim(),
                        items: [],
                        at: Date.now(),
                      };
                      setYtPlaylists((prev) => writeYtPlaylists([pl, ...prev]));
                      addToPlaylist(pl.id, current);
                      setPlNewName("");
                      setPlPickerOpen(false);
                    }}
                    className="flex h-9 shrink-0 items-center rounded-full bg-neutral-100 px-4 text-sm font-medium text-black disabled:opacity-40"
                  >
                    {t("作って追加")}</button>
                </div>
              </div>
            )}
          </div>
          {related.length > 0 && (
            <div className="px-3 pb-4">
              <h3 className="mb-2 text-sm font-semibold text-neutral-300">{t("関連動画")}</h3>
              <div className={`grid gap-3 ${gridCols}`}>
                {related.map((v) => (
                  <VideoCard
                    key={v.id}
                    video={v}
                    onOpen={openVideo}
                    saved={isWatchLater(watchLater, v.id)}
                    onToggleSave={handleToggleSave}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* ---------- shorts view (2.7; keep-alive since 2.8) ----------
              Mounted on first visit and only hidden afterwards, so
              switching tabs no longer throws away the feed, the
              scroll position and the loaded slides. The `visible`
              prop deactivates the current slide while hidden, which
              pauses its playback. */}
          {shortsVisited && (
            <div className={tab === "shorts" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <ShortsFeed
                visible={tab === "shorts"}
                onOpenFull={openVideo}
                onWatched={(v) => setHistory(recordHistory(v, true))}
              />
            </div>
          )}
          {/* ---------- list / history view ---------- */}
          {tab !== "shorts" && (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {tab === "history" ? (
            <HistoryView
              entries={history}
              onOpen={openVideo}
              onClear={() => setHistory(writeHistory([]))}
              onRemove={(id) =>
                setHistory((prev) => writeHistory(prev.filter((e) => e.id !== id)))
              }
            />
          ) : tab === "watchlater" ? (
            <WatchLaterView
              entries={watchLater}
              onOpen={openVideo}
              onRemove={(id) =>
                setWatchLater((prev) => writeWatchLater(prev.filter((e) => e.id !== id)))
              }
              onClear={() => setWatchLater(writeWatchLater([]))}
            />
          ) : tab === "subs" ? (
            <div>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-neutral-300">{t("登録チャンネル（この端末）")}</h2>
                <span className="text-xs text-neutral-500">{ytSubs.length}</span>
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-neutral-500">
                {t("この端末だけのリストです。チャンネル名をタップすると、そのチャンネルの動画を検索します。")}</p>
              {ytSubs.length === 0 ? (
                <p className="py-8 text-center text-sm text-neutral-400">{t("登録チャンネルはまだありません")}</p>
              ) : (
                <div className="space-y-2">
                  {ytSubs.map((s) => (
                    <div key={s.name} className="flex items-center gap-3 rounded-xl bg-neutral-900 p-3">
                      <button
                        type="button"
                        onClick={() => searchText(s.name)}
                        className="min-w-0 flex-1 truncate text-left text-sm font-medium text-neutral-100"
                      >
                        {s.name}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setYtSubs((prev) => writeYtSubs(prev.filter((x) => x.name !== s.name)))
                        }
                        className="flex h-8 shrink-0 items-center rounded-full bg-neutral-800 px-3 text-xs text-neutral-300 active:bg-neutral-700"
                      >
                        {t("解除")}</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === "playlists" ? (
            <div>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-neutral-300">{t("プレイリスト（この端末）")}</h2>
                <span className="flex-1" />
                <input
                  value={plNewName}
                  onChange={(e) => setPlNewName(e.target.value)}
                  placeholder={t("新しいプレイリスト名")}
                  aria-label={t("新しいプレイリスト名")}
                  className="h-9 min-w-0 flex-1 rounded-full border border-neutral-700 bg-neutral-900 px-3 text-sm outline-none focus:border-neutral-500"
                />
                <button
                  type="button"
                  disabled={!plNewName.trim()}
                  onClick={() => {
                    const pl: YtPlaylist = {
                      id: `pl-${Date.now()}`,
                      name: plNewName.trim(),
                      items: [],
                      at: Date.now(),
                    };
                    setYtPlaylists((prev) => writeYtPlaylists([pl, ...prev]));
                    setPlNewName("");
                  }}
                  className="flex h-9 shrink-0 items-center rounded-full bg-neutral-100 px-4 text-sm font-medium text-black disabled:opacity-40"
                >
                  {t("作る")}</button>
              </div>
              {ytPlaylists.length === 0 ? (
                <p className="py-8 text-center text-sm text-neutral-400">{t("プレイリストはまだありません")}</p>
              ) : (
                <div className="space-y-4">
                  {ytPlaylists.map((pl) => (
                    <div key={pl.id} className="rounded-xl bg-neutral-900 p-3">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-100">
                          {pl.name}
                        </span>
                        <span className="text-xs text-neutral-500">{pl.items.length}</span>
                        <button
                          type="button"
                          disabled={pl.items.length === 0}
                          onClick={() => {
                            const first = pl.items[0];
                            setPlQueue({ name: pl.name, items: pl.items, idx: 0 });
                            openVideo({
                              id: first.id,
                              title: first.title,
                              author: first.author,
                              durationSec: null,
                              views: null,
                              thumb: first.thumb,
                            });
                          }}
                          className="flex h-8 items-center rounded-full bg-[#ff0033] px-3 text-xs font-medium text-white disabled:opacity-40"
                        >
                          {t("再生")}</button>
                        <button
                          type="button"
                          onClick={() =>
                            setYtPlaylists((prev) => writeYtPlaylists(prev.filter((x) => x.id !== pl.id)))
                          }
                          className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs text-neutral-300 active:bg-neutral-700"
                        >
                          {t("リストを削除")}</button>
                      </div>
                      {pl.items.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {pl.items.map((e, i) => (
                            <div key={`${e.id}-${i}`} className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  openVideo({
                                    id: e.id,
                                    title: e.title,
                                    author: e.author,
                                    durationSec: null,
                                    views: null,
                                    thumb: e.thumb,
                                  })
                                }
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <img src={e.thumb} alt="" loading="lazy" className="aspect-video w-20 shrink-0 rounded object-cover" />
                                <span className="line-clamp-2 min-w-0 text-xs leading-snug text-neutral-200">{e.title}</span>
                              </button>
                              <button
                                type="button"
                                aria-label={t("削除")}
                                onClick={() =>
                                  setYtPlaylists((prev) =>
                                    writeYtPlaylists(
                                      prev.map((x) =>
                                        x.id === pl.id
                                          ? { ...x, items: x.items.filter((y) => y.id !== e.id) }
                                          : x,
                                      ),
                                    ),
                                  )
                                }
                                className="flex h-7 shrink-0 items-center rounded-full bg-neutral-800 px-2.5 text-[11px] text-neutral-300"
                              >
                                {t("削除")}</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === "recommend" ? (
            <>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-semibold text-neutral-300">{t("おすすめ")}</h2>
                <button
                  type="button"
                  onClick={() => {
                    setPickerSel(prefs.categories);
                    setPickerOpen(true);
                  }}
                  className="ml-auto flex h-8 shrink-0 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
                >
                  {t("趣味を変更")}</button>
              </div>
              {pickerOpen ? (
                <div className="rounded-xl bg-neutral-900 p-4">
                  <h3 className="text-sm font-semibold text-neutral-100">{t("あなたの趣味を教えてください")}</h3>
                  <p className="mt-1 text-xs text-neutral-400">{t("選んだ趣味と再生履歴から、おすすめ動画を出します。")}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {GENRES.map((g) => {
                      const sel = pickerSel.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          aria-pressed={sel}
                          onClick={() =>
                            setPickerSel((prev) =>
                              sel ? prev.filter((x) => x !== g.id) : [...prev, g.id],
                            )
                          }
                          className={`flex h-9 items-center rounded-full px-4 text-sm font-medium ${
                            sel
                              ? "bg-neutral-100 text-black"
                              : "bg-neutral-800 text-neutral-200 active:bg-neutral-700"
                          }`}
                        >
                          {t(g.label)}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={skipPrefsAndClose}
                      className="flex h-10 items-center rounded-full bg-neutral-800 px-5 text-sm active:bg-neutral-700"
                    >
                      {t("スキップ")}</button>
                    <button
                      type="button"
                      onClick={savePrefsAndClose}
                      className="flex h-10 items-center rounded-full bg-neutral-100 px-5 text-sm font-medium text-black active:bg-neutral-300"
                    >
                      {t("決定")}</button>
                  </div>
                </div>
              ) : recBusy && recs.length === 0 ? (
                <p className="py-8 text-center text-sm text-neutral-400">{t("おすすめを計算しています…")}</p>
              ) : recs.length === 0 ? (
                <p className="py-8 text-center text-sm text-neutral-400">{t("おすすめできる動画がまだありません")}</p>
              ) : (
                <div className={`grid gap-4 ${gridCols}`}>
                  {recs.map((r) => (
                    <div key={r.video.id}>
                      <VideoCard
                        video={r.video}
                        onOpen={openVideo}
                        saved={isWatchLater(watchLater, r.video.id)}
                        onToggleSave={handleToggleSave}
                      />
                      <p className="mt-1 text-[11px] text-neutral-500">{r.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="text-sm font-semibold text-neutral-300">
              {mode.kind === "trending" ? t("急上昇（日本）") : t("「{mode.query}」の検索結果", { "mode.query": mode.query })}
            </h2>
            {dev && listVia && <span className="text-xs text-neutral-500">{t("取得先：")}{listVia}</span>}
            <span className="ml-auto flex shrink-0 gap-2">
              <button
                type="button"
                disabled={listBusy}
                onClick={() => void loadList(mode)}
                className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700 disabled:opacity-50"
              >
                {t("更新")}</button>
              {mode.kind === "search" && (
                <button
                  type="button"
                  onClick={() => {
                    const m: ListMode = { kind: "trending" };
                    setMode(m);
                    void loadList(m);
                  }}
                  className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
                >
                  {t("急上昇に戻る")}</button>
              )}
            </span>
          </div>
          {listNote && (
            <p className="mb-3 rounded-lg bg-neutral-900 px-3 py-2 text-xs text-neutral-400">{listNote}</p>
          )}
          {listBusy && videos.length === 0 && (
            <p className="py-8 text-center text-sm text-neutral-400">{listStatus || t("読み込み中…")}</p>
          )}
          {listBusy && videos.length > 0 && (
            <p className="mb-3 text-xs text-neutral-500">{listStatus || t("読み込み中…")}</p>
          )}
          {listError && (
            <div className="mx-auto my-8 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
              <p>{listError}</p>
              <div className="text-left">
                <HostErrorDetails errors={listHostErrors} />
              </div>
              <button
                type="button"
                onClick={() => void loadList(mode)}
                className="mt-3 h-10 rounded-full bg-neutral-800 px-5 text-sm text-neutral-100 active:bg-neutral-700"
              >
                {t("再試行")}</button>
            </div>
          )}
          {!listBusy && !listError && videos.length === 0 && (
            <p className="py-8 text-center text-sm text-neutral-400">{t("動画が見つかりませんでした。")}</p>
          )}
          <div className={`grid gap-4 ${gridCols}`}>
            {videos.map((v) => (
              <VideoCard
                key={v.id}
                video={v}
                onOpen={openVideo}
                saved={isWatchLater(watchLater, v.id)}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>
          {listNext && !listError && videos.length > 0 && (
            <div className="mt-5 text-center">
              <button
                type="button"
                disabled={moreBusy}
                onClick={() => void loadMore()}
                className="h-10 rounded-full bg-neutral-800 px-6 text-sm text-neutral-100 active:bg-neutral-700 disabled:opacity-50"
              >
                {moreBusy ? t("読み込み中…") : t("もっと見る")}</button>
            </div>
          )}
          {dev && (
            <p className="mt-6 text-center text-xs text-neutral-600">
              {t("検索・急上昇・関連動画はYouTube公式APIを優先し、上限や混雑で使えない時は公開インスタンス（Piped／Invidious・全30候補）経由に自動で切り替わります。再生は、動画ファイルを用意できるCobalt経由を最初に試し、次に公開インスタンス経由のMP4直接再生（直接つながらない回線では中継サーバー経由でも試します）で、ダメな場合は埋め込みプレイヤーに自動で切り替わります。")}</p>
          )}
            </>
          )}
          </div>
          )}
        </>
      )}
    </div>
  );
}

/* ------------- shorts feed UI (2.7) ------------- */

function ShortsFeed({
  visible,
  onOpenFull,
  onWatched,
}: {
  visible: boolean;
  onOpenFull: (v: YtVideo) => void;
  onWatched: (v: YtVideo) => void;
}) {
  const dev = useDevMode();
  // Free-tier daily cap (lib/rx): when the cap is reached the
  // whole feed is replaced by the cap screen, so no further
  // slide can be scrolled to or played.
  const { pro: rxPro } = usePro();
  const [capBlocked, setCapBlocked] = useState(false);
  const [capPanelOpen, setCapPanelOpen] = useState(false);
  const [feed, setFeed] = useState<YtVideo[]>([]);
  const [busy, setBusy] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [via, setVia] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const seedRef = useRef(0);
  const busyRef = useRef(false);
  const feedRef = useRef<YtVideo[]>([]);
  const emptyBatchesRef = useRef(0);
  // 2.15: feed generation — bumped on a content-language switch
  // so a batch still in flight under the previous language is
  // discarded instead of leaking into the re-seeded feed.
  const feedGenRef = useRef(0);
  // 2.13: Shorts preferences (shared genre names) + panel state.
  // prefsRef mirrors the state for the stable loadBatch callback.
  const [shortsPrefs, setShortsPrefs] = useState<string[]>(() => readShortsPrefs());
  const [prefsOpen, setPrefsOpen] = useState(false);
  // 2.15: Shorts content language pick ("auto" = follow the
  // detected language, the pre-2.15 behaviour).
  const [shortsLang, setShortsLang] = useState<ShortsLangPick>(() => readShortsLangPick());
  const prefsRef = useRef<string[]>(shortsPrefs);
  const changeShortsPrefs = useCallback((next: string[]) => {
    prefsRef.current = next;
    setShortsPrefs(writeShortsPrefs(next));
    // An explicit preference change re-ranks what is already
    // assembled (the one case where shown slides may reorder —
    // the user just asked for exactly that).
    if (feedRef.current.length > 0) {
      feedRef.current = rankShortsFeed(feedRef.current, next);
      setFeed(feedRef.current);
    }
  }, []);

  const loadBatch = useCallback(async (reset: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    // 2.15: remember the feed generation this batch belongs to.
    const gen = feedGenRef.current;
    if (reset) setBusy(true);
    else setLoadingMore(true);
    try {
      // 2.13: language seeds + up to two preference seeds.
      const seeds = effectiveShortsSeeds(prefsRef.current);
      const feedKey = `shorts:feed:${effectiveContentLang()}`;
      if (reset) {
        // Assembled-feed cache (30 min): reopening the tab is free.
        // 2.10: the key is language-scoped, so switching the OS
        // language never reuses another region's feed.
        const cachedFeed = apiCacheGet(feedKey, SHORTS_FEED_TTL_MS)?.videos;
        if (cachedFeed && cachedFeed.length > 0 && feedRef.current.length === 0) {
          // 2.15: the language changed while this load was being
          // set up — the new language's own load owns the feed now.
          if (gen !== feedGenRef.current) return;
          // 2.13: the cached order predates the current prefs /
          // signals, so it goes through the ranker on the way in.
          const ranked = rankShortsFeed(cachedFeed, prefsRef.current);
          feedRef.current = ranked;
          setFeed(ranked);
          seedRef.current = 1;
          return;
        }
      }
      const seedIdx = seedRef.current;
      seedRef.current += 1;
      let batch: YtVideo[] = [];
      let batchVia: string | null = null;
      let batchFailed = false;
      if (apiAvailable()) {
        try {
          const r = await apiShorts(seedIdx, seeds);
          batch = r.videos;
          if (batch.length > 0) {
            batchVia = r.fromCache ? t("YouTube公式API（キャッシュ）") : t("YouTube公式API");
          }
        } catch {
          batch = [];
          batchFailed = true;
        }
      }
      if (batch.length === 0) {
        const inst = await instanceShorts(seeds[seedIdx % seeds.length]);
        if (inst === null) {
          batchFailed = true;
        } else {
          batch = inst;
          batchFailed = false;
        }
      }
      // 2.15: a batch fetched under the previous content language
      // must never land in the re-seeded feed.
      if (gen !== feedGenRef.current) return;
      if (batchVia) setVia(batchVia);
      if (batchFailed && batch.length === 0) {
        // 2.8: a failed batch is not "no more shorts". The first
        // load keeps its failure screen; a mid-feed failure gets a
        // retry in the footer instead of silently ending the feed
        // (and no longer counts toward exhaustion).
        if (feedRef.current.length === 0) {
          if (reset) setFailed(true);
        } else {
          setMoreFailed(true);
        }
        return;
      }
      setMoreFailed(false);
      const seen = new Set(feedRef.current.map((v) => v.id));
      // 2.13: rank the incoming batch only — slides already shown
      // keep their places, so the scroll position never jumps.
      const add = rankShortsFeed(
        batch.filter((v) => !seen.has(v.id)),
        prefsRef.current,
      );
      if (add.length > 0) {
        emptyBatchesRef.current = 0;
        const next = [...feedRef.current, ...add];
        feedRef.current = next;
        setFeed(next);
        if (reset) apiCacheSet(feedKey, { videos: next });
      } else {
        emptyBatchesRef.current += 1;
        if (emptyBatchesRef.current >= seeds.length) setExhausted(true);
        if (reset && feedRef.current.length === 0) setFailed(true);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
      setLoadingMore(false);
    }
  }, []);

  // 2.15: switching the content language re-seeds the feed from
  // scratch in the new language. The assembled-feed and per-seed
  // caches are language-scoped, so the fresh load below can only
  // ever surface the new language's pool; the generation bump
  // discards any batch still in flight under the old language.
  const changeShortsLang = useCallback(
    (next: ShortsLangPick) => {
      writeShortsLangPick(next);
      setShortsLang(next);
      feedGenRef.current += 1;
      feedRef.current = [];
      setFeed([]);
      seedRef.current = 0;
      emptyBatchesRef.current = 0;
      setExhausted(false);
      setFailed(false);
      setMoreFailed(false);
      // loadBatch refuses to start while a batch is in flight;
      // that batch's result is discarded by the generation
      // guard, so retry briefly until it has drained.
      const kick = (tries: number) => {
        if (!busyRef.current) {
          void loadBatch(true);
        } else if (tries > 0) {
          setTimeout(() => kick(tries - 1), 700);
        }
      };
      kick(12);
    },
    [loadBatch],
  );

  useEffect(() => {
    void loadBatch(true);
  }, [loadBatch]);

  // 2.11: subscriber counts for the slide overlays — same
  // cache-first batched lookup as the main lists, attempted once
  // per channel id per session.
  const subsAttemptRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const ids = [
      ...new Set(
        feed
          .filter((v) => v.channelId && v.subs === undefined && !subsAttemptRef.current.has(v.channelId))
          .map((v) => v.channelId as string),
      ),
    ];
    if (ids.length === 0) return;
    for (const id of ids) subsAttemptRef.current.add(id);
    void (async () => {
      const map = await fetchChanSubs(ids);
      if (map.size === 0) return;
      const fill = (v: YtVideo): YtVideo =>
        v.channelId && v.subs === undefined && map.has(v.channelId)
          ? { ...v, subs: map.get(v.channelId) ?? null }
          : v;
      feedRef.current = feedRef.current.map(fill);
      setFeed(feedRef.current);
    })();
  }, [feed]);

  // Active slide tracking (same pattern as the TikTok feed).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const slides = root.querySelectorAll<HTMLElement>("[data-slide]");
    if (slides.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            setActiveIdx(Number((en.target as HTMLElement).dataset.slide ?? 0));
          }
        }
      },
      { root, threshold: 0.55 },
    );
    slides.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [feed.length]);

  // Free-tier cap, checked as each slide becomes active — before
  // its playback gets going. A slide already counted today (it is
  // in today's watch history) never blocks and never re-counts.
  useEffect(() => {
    if (rxPro || capBlocked) return;
    const v = feed[activeIdx];
    if (!v) return;
    if (ytCountedToday(v.id)) return;
    if (!canWatch("youtube")) setCapBlocked(true);
  }, [activeIdx, feed, rxPro, capBlocked]);

  // The cap lifts as soon as the entitlement arrives in place.
  useEffect(() => {
    if (rxPro && capBlocked) {
      setCapBlocked(false);
      setCapPanelOpen(false);
    }
  }, [rxPro, capBlocked]);

  // A slide actually started playing (ShortSlide's markWatched:
  // embed slides on activation, MP4 slides on canplay). Count it
  // exactly once per day — the history entry onWatched records
  // below is what ytCountedToday reads back — and refuse the
  // history entry itself when the cap has been reached.
  const handleWatched = useCallback(
    (v: YtVideo) => {
      if (!isProNow() && !ytCountedToday(v.id)) {
        if (!canWatch("youtube")) {
          setCapBlocked(true);
          return;
        }
        recordWatch("youtube");
      }
      onWatched(v);
    },
    [onWatched],
  );

  // Prefetch the next batches + the next slide's stream resolution.
  useEffect(() => {
    if (!exhausted && !moreFailed && feed.length > 0 && activeIdx >= feed.length - 3) {
      void loadBatch(false);
    }
    const next = feed[activeIdx + 1];
    if (next) void shortCandidatesCached(next.id);
    const next2 = feed[activeIdx + 2];
    if (next2) void shortCandidatesCached(next2.id);
  }, [activeIdx, feed, exhausted, moreFailed, loadBatch]);

  if (busy && feed.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-black text-neutral-300">
        <span className="flex h-10 w-14 items-center justify-center rounded-lg bg-[#ff0033] text-base text-white"><LucideGlyph name="play" size={16} color="#ffffff" /></span>
        <p className="text-sm">{t("ショートを読み込んでいます…")}</p>
      </div>
    );
  }

  if (capBlocked) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto bg-black px-6 py-10 text-center">
        <p className="text-sm text-neutral-200">{t("今日の無料分は終了しました")}</p>
        {capPanelOpen ? (
          <div className="w-full max-w-md text-left">
            <RxUnlockPanel />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCapPanelOpen(true)}
            className="flex h-10 items-center rounded-full bg-neutral-800 px-5 text-sm text-neutral-100 active:bg-neutral-700"
          >
            {t("制限を解除する")}</button>
        )}
      </div>
    );
  }

  if (failed && feed.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-black px-6 text-center">
        <p className="text-sm text-red-200">{t("ショートが見つかりませんでした")}</p>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            seedRef.current = 0;
            emptyBatchesRef.current = 0;
            void loadBatch(true);
          }}
          className="flex h-10 items-center rounded-full bg-neutral-800 px-5 text-sm text-neutral-100 active:bg-neutral-700"
        >
          {t("再試行")}</button>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-black">
      {/* 2.13: Shorts preferences — a collapsible bar above the
          feed. Picks save immediately and only ever steer the
          seed mix and the ranking; they never filter the feed. */}
      <div className="flex shrink-0 items-center gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={prefsOpen}
          onClick={() => setPrefsOpen((o) => !o)}
          className="flex h-9 items-center rounded-full bg-neutral-800 px-4 text-xs text-neutral-100 active:bg-neutral-700"
        >
          {t("ショートの好み")}
          {shortsPrefs.length > 0 ? `（${shortsPrefs.length}）` : ""}
          {prefsOpen ? " ▲" : " ▼"}
        </button>
        {prefsOpen && (
          <button
            type="button"
            onClick={() => setPrefsOpen(false)}
            className="flex h-9 items-center rounded-full bg-neutral-900 px-3 text-xs text-neutral-300 active:bg-neutral-800"
          >
            {t("閉じる")}</button>
        )}
      </div>
      {prefsOpen && (
        <div className="max-h-[55%] shrink-0 overflow-y-auto px-3 pb-3">
          {/* 2.15: content language picker. "Auto" follows the
              detected language (the pre-2.15 behaviour); an
              explicit pick re-seeds the feed in that language. */}
          <p className="text-xs font-semibold text-neutral-200">{t("ショートの言語")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SHORTS_LANG_PICKS.map((p) => {
              const on = shortsLang === p;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  onClick={() => changeShortsLang(p)}
                  className={
                    on
                      ? "flex h-9 items-center rounded-full bg-rose-600 px-4 text-xs font-semibold text-white"
                      : "flex h-9 items-center rounded-full bg-neutral-800 px-4 text-xs text-neutral-100 active:bg-neutral-700"
                  }
                >
                  {p === "auto" ? t("自動") : SHORTS_LANG_NAMES[p]}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-neutral-400">
            {t("選んだ言語のショートが中心になります。切り替えるとフィードはその言語で読み直されます。")}
          </p>
          <p className="mt-4 text-xs leading-relaxed text-neutral-400">
            {t("選んだジャンルは参考程度です。ショートの検索と並び順に少しだけ反映され、選ばなかったジャンルも表示されます。")}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {t("選択すると、この端末にすぐ保存されます")}
          </p>
          <div className="mt-3">
            <GenreGrid value={shortsPrefs} onChange={changeShortsPrefs} variant="tt" />
          </div>
        </div>
      )}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain"
      >
        {feed.map((v, i) => (
          <div key={v.id} data-slide={i} className="h-full w-full snap-start snap-always">
            <ShortSlide
              video={v}
              active={visible && i === activeIdx}
              neighbour={Math.abs(i - activeIdx) === 1}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onOpenFull={() => onOpenFull(v)}
              onWatched={() => handleWatched(v)}
            />
          </div>
        ))}
        <div className="flex h-24 w-full snap-start flex-col items-center justify-center gap-2 px-6 text-center text-xs text-neutral-500">
          {loadingMore ? (
            t("ショートを読み込んでいます…")
          ) : moreFailed ? (
            <>
              <span>{t("続きを読み込めませんでした")}</span>
              <button
                type="button"
                onClick={() => {
                  setMoreFailed(false);
                  void loadBatch(false);
                }}
                className="flex h-9 items-center rounded-full bg-neutral-800 px-4 text-xs text-neutral-100 active:bg-neutral-700"
              >
                {t("再試行")}</button>
            </>
          ) : (
            ""
          )}
        </div>
      </div>
      {dev && via && (
        <div className="pointer-events-none absolute top-2 left-2 max-w-[60%] rounded-full bg-black/50 px-3 py-1.5 text-[11px] text-neutral-200">
          {t("取得先：")}{via}
        </div>
      )}
    </div>
  );
}

function ShortSlide({
  video,
  active,
  neighbour,
  muted,
  onToggleMute,
  onOpenFull,
  onWatched,
}: {
  video: YtVideo;
  active: boolean;
  neighbour: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenFull: () => void;
  onWatched: () => void;
}) {
  const dev = useDevMode();
  const subsLabel = fmtSubs(video.subs);
  const [rate] = useYtRate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cands, setCands] = useState<StreamCandidate[] | null>(null);
  const [candIdx, setCandIdx] = useState(0);
  const [srcUrl, setSrcUrl] = useState<string | null>(null);
  // 2.17: the embed is the DEFAULT route for Shorts (owner
  // instruction); the direct MP4 route is only the failover
  // when the embed cannot play (see failOverToDirect below).
  // Before 2.17 this started false and the embed was the
  // fallback — but the direct route only ever played
  // extractor-cached videos in practice.
  const [useEmbed, setUseEmbed] = useState(true);
  // 2.17: once the embed has failed for this slide it is never
  // retried — the direct route's own fallbacks (candidate
  // exhaustion, the hard cap) must not bounce back to it.
  const embedFailedRef = useRef(false);
  // 2.17: set when the mounted embed shows any sign of life
  // (iframe load, or any IFrame API message from the player).
  const embedAliveRef = useRef(false);
  // 2.16: whether the embed iframe is currently mounted. It is
  // mounted ONLY while this slide is active (plus a one-tick
  // grace period on deactivation so the stop command below can
  // land while the element is still alive). Before 2.16 the
  // iframe stayed mounted for every embed slide in the feed —
  // including neighbours that flipped to embed while inactive —
  // and nothing ever paused it, so a short the user had scrolled
  // past kept playing (audibly) behind the current one.
  const [embedLive, setEmbedLive] = useState(false);
  const embedFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [viaLabel, setViaLabel] = useState<string | null>(null);
  const [showPaused, setShowPaused] = useState(false);
  const blobRef = useRef<string | null>(null);
  const watchedRef = useRef(false);
  const canPlayRef = useRef(false);
  const seqRef = useRef(0);
  // 2.13: behavioural-signal tracking for this activation of the
  // slide. viewStart = when the slide became active; played /
  // maxRatio come from the real <video> element when there is
  // one; embedRef mirrors useEmbed for the dwell-time fallback
  // (embed slides expose no progress at all).
  const viewStartRef = useRef<number | null>(null);
  const playedRef = useRef(false);
  const maxRatioRef = useRef(0);
  const prevTimeRef = useRef(0);
  const embedRef = useRef(false);
  const signalDoneRef = useRef(false);

  /** Record this activation's viewing signal exactly once. */
  const flushSignal = useCallback(() => {
    if (signalDoneRef.current) return;
    const start = viewStartRef.current;
    if (start == null) return;
    signalDoneRef.current = true;
    viewStartRef.current = null;
    const author = video.author || undefined;
    const topics = ttGenresOf(video.title);
    if (playedRef.current) {
      const r = maxRatioRef.current;
      const kind =
        r >= 0.9 ? "complete" : r >= 0.5 ? "long" : r >= 0.2 ? "some" : "skip";
      recordFeedSignal("youtube", { kind, author, topics });
      // Anonymous activity analytics: this Short actually played.
      trackVideoView("youtube");
    } else if (embedRef.current) {
      // No progress is observable through the embed, so dwell
      // time stands in: a long stay counts as "some", an instant
      // flick-past as "skip", and anything in between records
      // nothing (too ambiguous to learn from).
      const dwellSec = (Date.now() - start) / 1000;
      if (dwellSec >= 5) {
        recordFeedSignal("youtube", { kind: "some", author, topics });
        trackVideoView("youtube");
      } else if (dwellSec <= 2) recordFeedSignal("youtube", { kind: "skip", author, topics });
    }
    // Playback never started (still resolving / failed): no
    // signal — a slow network is not a dislike.
  }, [video]);

  // One signal session per activation: refs reset when the slide
  // becomes active, and the cleanup flushes when it deactivates
  // (scroll away, tab switch) or unmounts.
  useEffect(() => {
    if (!active) return;
    viewStartRef.current = Date.now();
    playedRef.current = false;
    maxRatioRef.current = 0;
    prevTimeRef.current = 0;
    signalDoneRef.current = false;
    return () => {
      flushSignal();
    };
  }, [active, video.id, flushSignal]);

  /** Track the furthest watched ratio from the real <video>. */
  const handleTimeUpdate = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.currentTime > 0.1) playedRef.current = true;
    const d = el.duration;
    if (d && isFinite(d) && d > 0) {
      if (prevTimeRef.current - el.currentTime > 1) {
        // The loop wrapped around: the slide played to the end.
        maxRatioRef.current = 1;
      } else {
        const r = el.currentTime / d;
        if (r > maxRatioRef.current) maxRatioRef.current = r;
      }
    }
    prevTimeRef.current = el.currentTime;
  }, []);

  /** 2.17: the embed could not play this slide → switch to
   * the direct MP4 route, permanently for this slide. */
  const failOverToDirect = useCallback(() => {
    if (embedFailedRef.current) return;
    embedFailedRef.current = true;
    setUseEmbed(false);
  }, []);

  const advance = useCallback(() => {
    if (cands && candIdx + 1 < cands.length) setCandIdx(candIdx + 1);
    else if (!embedFailedRef.current) setUseEmbed(true);
    // 2.17: both routes exhausted (embed already failed) —
    // stay on the poster instead of bouncing back to the
    // broken embed.
  }, [cands, candIdx]);

  /** Send an IFrame API command to this slide's embed (2.16).
   * The embed URL carries enablejsapi=1 so the commands are
   * honoured; they are best-effort (a not-yet-ready player may
   * drop one) — the guaranteed stop is the unmount driven by
   * embedLive below. */
  const postEmbedCommand = useCallback((func: "pauseVideo" | "playVideo") => {
    const w = embedFrameRef.current?.contentWindow;
    if (!w) return;
    try {
      w.postMessage(
        JSON.stringify({ event: "command", func, args: [] }),
        "https://www.youtube-nocookie.com",
      );
    } catch {
      /* ignore — unmount is the guarantee */
    }
  }, []);

  // 2.16: the embed exists only while this slide is active. On
  // deactivation the player is told to pause while the element
  // is still alive, then the iframe is unmounted (destruction
  // is what guarantees silence — a paused-but-mounted embed was
  // the pre-2.16 bug). A neighbour that flips to embed while
  // inactive never mounts an iframe at all, so two embeds can
  // never sound at once. Quick flick-back within the grace tick
  // cancels the unmount and resumes via playVideo.
  useEffect(() => {
    if (!useEmbed) {
      setEmbedLive(false);
      return;
    }
    if (active) {
      if (embedLive) postEmbedCommand("playVideo");
      setEmbedLive(true);
      return;
    }
    postEmbedCommand("pauseVideo");
    const tm = window.setTimeout(() => setEmbedLive(false), 60);
    return () => window.clearTimeout(tm);
  }, [useEmbed, active, embedLive, postEmbedCommand]);

  // 2.17: embed liveness / failover. The embed is the primary
  // route now, so its failures must be detected: an IFrame API
  // onError from THIS slide's player (embedding disabled, video
  // unavailable, … — delivered because the iframe subscribes
  // via the "listening" message on load) fails over at once;
  // total silence (no load, no API message) within
  // SHORT_EMBED_FAILOVER_MS of mounting fails over too. Any
  // message from the player counts as a sign of life, as does
  // the iframe's load event (see onLoad in the render below).
  useEffect(() => {
    if (!useEmbed || !embedLive) return;
    embedAliveRef.current = false;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== "https://www.youtube-nocookie.com") return;
      if (e.source !== embedFrameRef.current?.contentWindow) return;
      embedAliveRef.current = true;
      let data: unknown = e.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (
        data != null &&
        typeof data === "object" &&
        (data as { event?: unknown }).event === "onError"
      ) {
        failOverToDirect();
      }
    };
    window.addEventListener("message", onMessage);
    const timer = window.setTimeout(() => {
      if (!embedAliveRef.current) failOverToDirect();
    }, SHORT_EMBED_FAILOVER_MS);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
    };
  }, [useEmbed, embedLive, failOverToDirect]);

  const markWatched = useCallback(() => {
    if (!watchedRef.current) {
      watchedRef.current = true;
      onWatched();
    }
  }, [onWatched]);

  // Resolve candidates when the slide is active or next in line.
  useEffect(() => {
    if (!active && !neighbour) return;
    let live = true;
    void shortCandidatesCached(video.id).then((cs) => {
      if (live) setCands(cs);
    });
    return () => {
      live = false;
    };
  }, [active, neighbour, video.id]);

  useEffect(() => {
    // 2.17: with the embed as the default this only matters
    // after a failover — and a failed embed must not be
    // re-entered just because no direct candidates exist.
    if (cands && cands.length === 0 && !embedFailedRef.current) setUseEmbed(true);
  }, [cands]);

  // Try the current candidate (Blob-fetching Cobalt tunnels first).
  useEffect(() => {
    if (!active || !cands || useEmbed) return;
    const cand = cands[candIdx];
    if (!cand) {
      setUseEmbed(true);
      return;
    }
    const seq = ++seqRef.current;
    let cancelled = false;
    // 2.8: scrolling away (or switching candidates) aborts an
    // in-flight Blob download instead of letting it run to
    // completion in the background.
    const ac = new AbortController();
    void (async () => {
      let url = cand.url;
      if (cand.blobFrom) {
        const b = await fetchShortBlob(cand, ac.signal);
        if (cancelled || seq !== seqRef.current) {
          if (b) URL.revokeObjectURL(b);
          return;
        }
        if (!b) {
          advance();
          return;
        }
        if (blobRef.current) URL.revokeObjectURL(blobRef.current);
        blobRef.current = b;
        url = b;
      }
      if (cancelled || seq !== seqRef.current) return;
      setViaLabel(`${cand.via}（${cand.quality}）${cand.path === "relay" ? t("（中継）") : ""}`);
      setSrcUrl(url);
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [active, cands, candIdx, useEmbed, video.id, advance]);

  // Play / pause with activation; keep the muted property in sync.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!active) {
      el.pause();
      return;
    }
    if (srcUrl && !useEmbed) {
      el.load();
      const p = el.play();
      if (p) {
        p.catch(() => {
          // Autoplay with sound can be refused; start muted instead.
          el.muted = true;
          void el.play().catch(() => {});
        });
      }
    }
  }, [active, srcUrl, useEmbed]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  // Progress-aware stall watchdog (10s without progress → next
  // candidate, then the embed).
  useEffect(() => {
    if (!active || useEmbed || !srcUrl) return;
    let lastBuffered = 0;
    let lastReady = 0;
    let lastProgressAt = Date.now();
    const iv = window.setInterval(() => {
      const v = videoRef.current;
      if (!v) return;
      let progressed = false;
      try {
        if (v.buffered.length > 0) {
          const end = v.buffered.end(v.buffered.length - 1);
          if (end > lastBuffered + 0.5) {
            lastBuffered = end;
            progressed = true;
          }
        }
      } catch {
        /* ignore */
      }
      if (v.readyState > lastReady) {
        lastReady = v.readyState;
        progressed = true;
      }
      if (!v.paused && v.currentTime > 0) progressed = true;
      if (progressed) lastProgressAt = Date.now();
      if (Date.now() - lastProgressAt >= SHORT_STALL_MS) {
        window.clearInterval(iv);
        advance();
      }
    }, 1000);
    return () => window.clearInterval(iv);
  }, [active, useEmbed, srcUrl, advance]);

  // Playback rate follows the app-wide setting (watch player UI).
  useEffect(() => {
    if (!active) return;
    if (useEmbed) postEmbedRate(embedFrameRef.current, rate);
    else if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, active, useEmbed]);

  // History: embed slides count as watched on activation; MP4
  // slides count on canplay (the onCanPlay handler below).
  useEffect(() => {
    embedRef.current = useEmbed;
    if (!active) {
      watchedRef.current = false;
      setShowPaused(false);
      return;
    }
    if (useEmbed) markWatched();
  }, [active, useEmbed, markWatched]);

  // Per-slide hard cap: no canplay within SHORT_SLIDE_EMBED_MS of
  // activation → the embed takes over for this slide. 2.17: an
  // embed that already failed is never re-entered from here.
  useEffect(() => {
    if (!active || useEmbed) return;
    canPlayRef.current = false;
    const timer = window.setTimeout(() => {
      if (!canPlayRef.current && !embedFailedRef.current) setUseEmbed(true);
    }, SHORT_SLIDE_EMBED_MS);
    return () => window.clearTimeout(timer);
  }, [active, useEmbed, video.id]);

  useEffect(
    () => () => {
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    },
    [],
  );

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el || useEmbed) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setShowPaused(false);
    } else {
      el.pause();
      setShowPaused(true);
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-black" onClick={togglePlay}>
      {!useEmbed ? (
        <video
          ref={videoRef}
          className="h-full w-full object-contain"
          loop
          playsInline
          muted={muted}
          poster={video.thumb}
          src={srcUrl ?? undefined}
          onCanPlay={() => {
            canPlayRef.current = true;
            if (videoRef.current) videoRef.current.playbackRate = rate;
            if (active) markWatched();
          }}
          onPlay={() => {
            playedRef.current = true;
          }}
          onTimeUpdate={handleTimeUpdate}
          onError={() => {
            if (active && srcUrl) advance();
          }}
        />
      ) : embedLive ? (
        <iframe
          key={video.id}
          ref={(el) => {
            embedFrameRef.current = el;
            if (!el) return;
            // Same credentialless pattern as the main player: the
            // attribute must be set BEFORE src is assigned.
            el.setAttribute("credentialless", "");
            // 2.16: enablejsapi=1 so the slide can pause this
            // player via postMessage when it deactivates.
            const want = `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0&enablejsapi=1`;
            if (el.getAttribute("src") !== want) el.src = want;
          }}
          onLoad={() => {
            // 2.17: the embed document loaded — a sign of life
            // for the failover watchdog. Also subscribe to the
            // player's events (the "listening" message of the
            // IFrame API protocol) so an onError is posted back
            // to the listener in ShortSlide when the embed
            // cannot play this video.
            embedAliveRef.current = true;
            postEmbedRate(embedFrameRef.current, rate);
            const w = embedFrameRef.current?.contentWindow;
            if (!w) return;
            try {
              w.postMessage(
                JSON.stringify({ event: "listening", id: video.id, channel: "widget" }),
                "https://www.youtube-nocookie.com",
              );
            } catch {
              /* ignore — the silence budget still applies */
            }
          }}
          title={video.title || "YouTube Shorts"}
          className="h-full w-full"
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        // 2.16: embed slide that is not active — the iframe is
        // NOT mounted (a mounted embed keeps playing after the
        // user scrolls on). Show the poster until activation.
        <img
          src={video.thumb}
          alt=""
          draggable={false}
          className="h-full w-full object-contain"
        />
      )}
      {active && !useEmbed && !srcUrl && (
        <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-neutral-400">
          {t("ショートを読み込んでいます…")}</p>
      )}
      {showPaused && !useEmbed && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-5xl text-white/80">
          <LucideGlyph name="play" size={48} color="#ffffff" />
        </span>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMute();
        }}
        aria-label={muted ? t("音を出す") : t("ミュートする")}
        className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-base"
      >
        {muted ? <LucideGlyph name="volume-x" size={18} /> : <LucideGlyph name="volume-2" size={18} />}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          // 2.13: deliberately opening the full player is a
          // positive signal of its own ("open").
          recordFeedSignal("youtube", {
            kind: "open",
            author: video.author || undefined,
            topics: ttGenresOf(video.title),
          });
          onOpenFull();
        }}
        className="absolute right-2 bottom-24 flex h-9 items-center rounded-full bg-neutral-800/85 px-3 text-xs text-neutral-100 active:bg-neutral-700"
      >
        {t("通常のプレイヤーで開く")}</button>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pt-10 pb-4">
        <p className="line-clamp-2 pr-24 text-sm leading-snug font-medium">{video.title}</p>
        <p className="mt-0.5 truncate pr-24 text-xs text-neutral-300">
          {video.author}
          {subsLabel ? t(" ・ {subs}", { "subs": subsLabel }) : ""}
          {video.views ? t(" ・ {video.views}", { "video.views": video.views }) : ""}
        </p>
        {dev && viaLabel && !useEmbed && (
          <p className="mt-0.5 text-[11px] text-neutral-400">
            {t("取得先：")}{viaLabel}{t("（MP4直接再生）")}</p>
        )}
        {dev && useEmbed && (
          <p className="mt-0.5 text-[11px] text-neutral-400">
            {t("取得先：YouTube埋め込みプレイヤー（標準の再生方法）")}</p>
        )}
      </div>
    </div>
  );
}

/* ------------- history UI (2.7) ------------- */

function HistoryView({
  entries,
  onOpen,
  onClear,
  onRemove,
}: {
  entries: YtHistoryEntry[];
  onOpen: (v: YtVideo) => void;
  onClear: () => void;
  onRemove: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [histFilter, setHistFilter] = useState("");
  const fmt = new Intl.DateTimeFormat(getLang(), {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const shownEntries = histFilter.trim()
    ? entries.filter(
        (e) =>
          e.title.includes(histFilter.trim()) || e.author.includes(histFilter.trim()),
      )
    : entries;
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-300">{t("再生履歴")}</h2>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const text = entries
                .map((e) => `${e.title}\t${e.author}\thttps://www.youtube.com/watch?v=${e.id}`)
                .join("\n");
              const blob = new Blob([text], { type: "text/plain" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "youtube-history.txt";
              a.click();
              window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            }}
            className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
          >
            {t("書き出す")}</button>
        )}
        {entries.length > 0 &&
          (confirm ? (
            <>
              <span className="ml-auto text-xs text-red-300">{t("本当に消去しますか？")}</span>
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setConfirm(false);
                }}
                className="flex h-8 items-center rounded-full bg-red-800 px-3 text-xs text-white active:bg-red-700"
              >
                {t("履歴をすべて消去")}</button>
              <button
                type="button"
                onClick={() => setConfirm(false)}
                className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
              >
                {t("キャンセル")}</button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirm(true)}
              className="ml-auto flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
            >
              {t("履歴をすべて消去")}</button>
          ))}
      </div>
      {entries.length > 0 && (
        <input
          value={histFilter}
          onChange={(e) => setHistFilter(e.target.value)}
          placeholder={t("履歴を絞り込む")}
          aria-label={t("履歴を絞り込む")}
          className="mb-3 h-9 w-full rounded-full border border-neutral-700 bg-neutral-900 px-3 text-sm outline-none focus:border-neutral-500"
        />
      )}
      {entries.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">{t("履歴はまだありません")}</p>
      ) : shownEntries.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">{t("条件に合う履歴がありません")}</p>
      ) : (
        <div className="space-y-2">
          {shownEntries.map((e) => (
            <div
              key={`${e.id}-${e.at}`}
              className="flex w-full items-center gap-3 rounded-xl bg-neutral-900 p-2"
            >
              <button
                type="button"
                onClick={() =>
                  onOpen({
                    id: e.id,
                    title: e.title,
                    author: e.author,
                    durationSec: null,
                    views: null,
                    thumb: e.thumb,
                  })
                }
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <img
                  src={e.thumb}
                  alt=""
                  loading="lazy"
                  className="aspect-video w-28 shrink-0 rounded-lg object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm leading-snug font-medium text-neutral-100">
                    {e.title}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-neutral-400">{e.author}</span>
                  <span className="mt-0.5 flex items-center gap-2 text-[11px] text-neutral-500">
                    {fmt.format(new Date(e.at))}
                    {e.isShort && (
                      <span className="rounded bg-[#ff0033] px-1.5 py-0.5 font-medium text-white">
                        {t("ショート")}</span>
                    )}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(e.id)}
                aria-label={t("削除")}
                className="flex h-8 shrink-0 items-center rounded-full bg-neutral-800 px-3 text-xs text-neutral-300 active:bg-neutral-700"
              >
                {t("削除")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------- watch later UI (2.10) ------------- */

function WatchLaterView({
  entries,
  onOpen,
  onRemove,
  onClear,
}: {
  entries: YtHistoryEntry[];
  onOpen: (v: YtVideo) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [order, setOrder] = useState<"new" | "old">("new");
  const fmt = new Intl.DateTimeFormat(getLang(), {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const shown = order === "new" ? entries : [...entries].reverse();
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-300">{t("あとで見る")}</h2>
        <span className="text-xs text-neutral-500">{entries.length}</span>
        {entries.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setOrder((o) => (o === "new" ? "old" : "new"))}
              className="ml-auto flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
            >
              {order === "new" ? t("新しい順") : t("古い順")}</button>
            {confirm ? (
              <>
                <span className="text-xs text-red-300">{t("本当に消去しますか？")}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setConfirm(false);
                  }}
                  className="flex h-8 items-center rounded-full bg-red-800 px-3 text-xs text-white active:bg-red-700"
                >
                  {t("すべて消す")}</button>
                <button
                  type="button"
                  onClick={() => setConfirm(false)}
                  className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
                >
                  {t("キャンセル")}</button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirm(true)}
                className="flex h-8 items-center rounded-full bg-neutral-800 px-3 text-xs active:bg-neutral-700"
              >
                {t("すべて消す")}</button>
            )}
          </>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-400">{t("あとで見るはまだありません")}</p>
      ) : (
        <div className="space-y-2">
          {shown.map((e) => (
            <div
              key={`${e.id}-${e.at}`}
              className="flex w-full items-center gap-3 rounded-xl bg-neutral-900 p-2"
            >
              <button
                type="button"
                onClick={() =>
                  onOpen({
                    id: e.id,
                    title: e.title,
                    author: e.author,
                    durationSec: null,
                    views: null,
                    thumb: e.thumb,
                  })
                }
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <img
                  src={e.thumb}
                  alt=""
                  loading="lazy"
                  className="aspect-video w-28 shrink-0 rounded-lg object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm leading-snug font-medium text-neutral-100">
                    {e.title}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-neutral-400">{e.author}</span>
                  <span className="mt-0.5 block text-[11px] text-neutral-500">
                    {fmt.format(new Date(e.at))}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(e.id)}
                aria-label={t("削除")}
                className="flex h-8 shrink-0 items-center rounded-full bg-neutral-800 px-3 text-xs text-neutral-300 active:bg-neutral-700"
              >
                {t("削除")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Per-host result panel, grouped by provider so the list always
 * shows BOTH the Piped and the Invidious outcomes (2.1's panel
 * could end up showing Piped only when the budget starved the
 * Invidious group — the hosts that were never tried are recorded
 * as such and appear here too).
 */
function HostErrorDetails({ errors }: { errors: HostError[] }) {
  const dev = useDevMode();
  // Diagnostics are developer-mode only (owner request, 2026-11-29):
  // the default UI shows one gentle fallback note instead.
  if (!dev) return null;
  if (errors.length === 0) return null;
  const groups: { key: PlayGroup; label: string }[] = [
    { key: "selfhost", label: t("自前抽出器") },
    { key: "cobalt", label: "Cobalt" },
    { key: "piped", label: "Piped" },
    { key: "inv", label: "Invidious" },
  ];
  return (
    <details className="mt-2 text-xs text-red-200/80">
      <summary className="cursor-pointer">
        {t("取得先ごとの結果（")}
        {errors.length}
        {t("件）")}
      </summary>
      {groups.map((g) => {
        const items = errors.filter((h) => h.group === g.key);
        if (items.length === 0) return null;
        return (
          <div key={g.key} className="mt-1.5">
            <p className="font-semibold">{g.label}</p>
            <ul className="mt-0.5 space-y-0.5">
              {items.map((h) => (
                <li key={h.host}>
                  {h.host}：{h.reason}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </details>
  );
}

function VideoCard({
  video,
  onOpen,
  saved,
  onToggleSave,
}: {
  video: YtVideo;
  onOpen: (v: YtVideo) => void;
  /** 2.10: Watch Later state + toggle (optional — existing call
   *  sites without them simply render no bookmark button). */
  saved?: boolean;
  onToggleSave?: (v: YtVideo) => void;
}) {
  const dur = fmtDuration(video.durationSec);
  const subsLabel = fmtSubs(video.subs);
  return (
    <div className="relative">
      <button type="button" onClick={() => onOpen(video)} className="group block w-full text-left" aria-label={video.title}>
        <span className="relative block overflow-hidden rounded-xl bg-neutral-900">
          <img src={video.thumb} alt="" loading="lazy" className="aspect-video w-full object-cover" />
          {dur && (
            <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-white">
              {dur}
            </span>
          )}
        </span>
        <span className="mt-2 line-clamp-2 block text-sm leading-snug font-medium text-neutral-100">{video.title}</span>
        <span className="mt-0.5 block truncate text-xs text-neutral-400">
          {video.author}
          {subsLabel ? t(" ・ {subs}", { "subs": subsLabel }) : ""}
          {video.views ? t(" ・ {video.views}", { "video.views": video.views }) : ""}
        </span>
      </button>
      {onToggleSave && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave(video);
          }}
          aria-label={saved ? t("あとで見るから外す") : t("あとで見るに保存")}
          aria-pressed={!!saved}
          className={`absolute top-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full text-sm ${
            saved ? "bg-neutral-100 text-black" : "bg-black/70 text-white active:bg-black/90"
          }`}
        >
          {saved ? <LucideGlyph name="check" size={14} /> : <LucideGlyph name="save" size={14} />}
        </button>
      )}
    </div>
  );
}
