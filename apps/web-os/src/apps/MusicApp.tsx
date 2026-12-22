import { useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";
import { clearNowPlaying, onNowPlayingCommand, publishNowPlaying } from "../lib/nowPlaying";
import { useLocal } from "./packs/shared";

import { t as tr } from "../lib/i18n";
import "./i18n/MusicApp";
import { I18nText } from "../components/I18nText";
/**
 * Music — upgraded to a REAL music app (2026-11-26): browse and play
 * actual tracks via the Audius public API (keyless, CORS `*`,
 * measured 2026-11-26). Trending list + search; playback streams the
 * full track from Audius content nodes through an <audio> element.
 * The original WebAudio synth player is kept as the 「シンセ」 tab —
 * nothing was removed. On API errors the app says so and offers
 * retry (never a silent blank).
 *
 * B05 (2026-11-30): favorites + history tabs, genre trending, sort,
 * prev/next with auto-advance, shuffle, repeat (off/all/one),
 * playback speed, volume, sleep timer, next-up display and a
 * per-track link copy were added around the same fetch/play core.
 * Favorites/history live in new localStorage keys; nothing existing
 * was stored by this app before, so no migration is needed.
 */

const API_HOSTS = ["https://discoveryprovider.audius.co", "https://api.audius.co"];

interface AudiusTrack {
  id?: string;
  track_id?: number;
  title: string;
  user?: { name?: string; handle?: string };
  artwork?: { "150x150"?: string };
  duration?: number;
  genre?: string;
  play_count?: number;
  permalink?: string;
}

function trackId(t: AudiusTrack): string {
  return String(t.id ?? t.track_id ?? "");
}

/** Fetch with a hard timeout: a stalled connection must become the
 *  error + retry state, never an infinite spinner. */
async function fetchT(url: string, ms = 25000): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function audius<T>(path: string): Promise<T> {
  let lastErr: unknown = null;
  for (const host of API_HOSTS) {
    try {
      const res = await fetchT(`${host}${path}`);
      if (!res.ok) throw new Error(`Audius ${res.status}`);
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Audius fetch failed");
}

function fmtDur(sec?: number): string {
  if (!sec && sec !== 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtNum(n?: number): string {
  if (n === undefined) return "";
  if (n >= 10000) return tr("{man}万", { "man": (n / 10000).toFixed(1) });
  return String(n);
}

const GENRES: { label: string; value: string }[] = [
  { label: tr("すべて"), value: "" },
  { label: "Electronic", value: "Electronic" },
  { label: "Hip-Hop/Rap", value: "Hip-Hop/Rap" },
  { label: "Alternative", value: "Alternative" },
  { label: "Rock", value: "Rock" },
  { label: "Pop", value: "Pop" },
  { label: "R&B/Soul", value: "R&B/Soul" },
  { label: "Jazz", value: "Jazz" },
  { label: "Classical", value: "Classical" },
  { label: "Podcasts", value: "Podcasts" },
];

type Tab = "trending" | "search" | "favorites" | "history";
type SortMode = "api" | "plays" | "title" | "duration";
type RepeatMode = "off" | "all" | "one";

/* ---------------- Audius browser ---------------- */

function AudiusBrowser() {
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<Tab>("trending");
  const [tracks, setTracks] = useState<AudiusTrack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("");
  const [sort, setSort] = useState<SortMode>("api");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [favs, setFavs] = useLocal<AudiusTrack[]>("webos.music.favs.v1", []);
  const [history, setHistory] = useLocal<AudiusTrack[]>("webos.music.history.v1", []);
  const [shuffle, setShuffle] = useLocal("webos.music.shuffle.v1", false);
  const [repeat, setRepeat] = useLocal<RepeatMode>("webos.music.repeat.v1", "off");
  const [speed, setSpeed] = useLocal("webos.music.speed.v1", 1);
  const [volume, setVolume] = useLocal("webos.music.volume.v1", 0.9);
  const [sleepMin, setSleepMin] = useState(0);
  const [copied, setCopied] = useState("");
  const [prog, setProg] = useState({ cur: 0, dur: 0 });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sleepTimer = useRef<number | null>(null);

  const loadTrending = async (g = genre) => {
    setError(null);
    setTracks(null);
    try {
      const data = await audius<{ data: AudiusTrack[] }>(
        `/v1/tracks/trending?limit=24${g ? `&genre=${encodeURIComponent(g)}` : ""}`,
      );
      setTracks(data.data ?? []);
    } catch {
      setError(tr("曲を読み込めませんでした（通信エラー）。"));
    }
  };

  useEffect(() => {
    void loadTrending("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setError(null);
    setTracks(null);
    try {
      const data = await audius<{ data: AudiusTrack[] }>(
        `/v1/tracks/search?query=${encodeURIComponent(q)}&limit=24`,
      );
      setTracks(data.data ?? []);
    } catch {
      setError(tr("検索できませんでした（通信エラー）。"));
    }
  };

  const playTrack = (t: AudiusTrack) => {
    const id = trackId(t);
    const audio = audioRef.current;
    if (!audio || !id) return;
    setCurrentId(id);
    setProg({ cur: 0, dur: 0 });
    audio.src = `${API_HOSTS[0]}/v1/tracks/${encodeURIComponent(id)}/stream`;
    audio.playbackRate = speed;
    void audio.play().catch(() => setError(tr("再生できませんでした（通信エラー）。")));
    setHistory((h) => [t, ...h.filter((x) => trackId(x) !== id)].slice(0, 30));
  };

  const togglePlay = (t: AudiusTrack) => {
    const id = trackId(t);
    const audio = audioRef.current;
    if (!audio || !id) return;
    if (currentId === id) {
      if (playing) audio.pause();
      else void audio.play().catch(() => {});
      return;
    }
    playTrack(t);
  };

  // Mini player (review #9): publish the current track to the
  // shell's now-playing bus and obey its transport commands.
  const currentTrack =
    [...history, ...favs, ...(tracks ?? [])].find((x) => trackId(x) === currentId) ?? null;
  useEffect(() => {
    if (!currentId) return;
    publishNowPlaying({
      appId: "music",
      kind: "music",
      title: currentTrack?.title ?? "再生中",
      subtitle: currentTrack?.user?.name,
      playing,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, playing, currentTrack?.title]);
  useEffect(() => {
    const off = onNowPlayingCommand("music", (action) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (action === "toggle") {
        if (playing) audio.pause();
        else void audio.play().catch(() => {});
      } else {
        audio.pause();
        setCurrentId(null);
        clearNowPlaying("music");
      }
    });
    return () => {
      off();
      clearNowPlaying("music");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const baseList: AudiusTrack[] = tab === "favorites" ? favs : tab === "history" ? history : tracks ?? [];
  const displayList = (() => {
    const arr = [...baseList];
    if (sort === "plays") arr.sort((a, b) => (b.play_count ?? 0) - (a.play_count ?? 0));
    else if (sort === "title") arr.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "duration") arr.sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0));
    return arr;
  })();
  const queueRef = useRef({ list: displayList, repeat, shuffle });
  queueRef.current = { list: displayList, repeat, shuffle };
  const currentIdx = displayList.findIndex((t) => trackId(t) === currentId);
  const current = currentIdx >= 0 ? displayList[currentIdx] : null;
  const nextTrack = (() => {
    if (currentIdx < 0 || displayList.length === 0) return null;
    if (repeat === "one") return current;
    if (shuffle && displayList.length > 1) {
      let n = currentIdx;
      while (n === currentIdx) n = Math.floor(Math.random() * displayList.length);
      return displayList[n];
    }
    if (currentIdx + 1 < displayList.length) return displayList[currentIdx + 1];
    return repeat === "all" ? displayList[0] : null;
  })();

  const step = (dir: 1 | -1) => {
    if (displayList.length === 0) return;
    if (dir === 1 && nextTrack) { playTrack(nextTrack); return; }
    const n = (currentIdx + dir + displayList.length) % displayList.length;
    playTrack(displayList[n]);
  };

  const handleEnded = () => {
    setPlaying(false);
    const { list, repeat: rep, shuffle: sh } = queueRef.current;
    const idx = list.findIndex((t) => trackId(t) === currentId);
    if (idx < 0) return;
    if (rep === "one") { playTrack(list[idx]); return; }
    if (sh && list.length > 1) {
      let n = idx;
      while (n === idx) n = Math.floor(Math.random() * list.length);
      playTrack(list[n]);
      return;
    }
    if (idx + 1 < list.length) playTrack(list[idx + 1]);
    else if (rep === "all") playTrack(list[0]);
  };

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    if (sleepTimer.current) window.clearTimeout(sleepTimer.current);
    if (sleepMin > 0) {
      sleepTimer.current = window.setTimeout(() => { audioRef.current?.pause(); }, sleepMin * 60000);
    }
    return () => { if (sleepTimer.current) window.clearTimeout(sleepTimer.current); };
  }, [sleepMin]);

  const isFav = (id: string) => favs.some((f) => trackId(f) === id);
  const toggleFav = (t: AudiusTrack) => {
    const id = trackId(t);
    setFavs((f) => (f.some((x) => trackId(x) === id) ? f.filter((x) => trackId(x) !== id) : [t, ...f]));
  };
  const copyLink = (t: AudiusTrack) => {
    const url = t.permalink ? `https://audius.co${t.permalink}` : `https://audius.co/search?q=${encodeURIComponent(t.title)}`;
    const done = (ok: boolean) => {
      setCopied(ok ? tr("リンクをコピーしました") : tr("コピーに失敗しました"));
      window.setTimeout(() => setCopied(""), 2500);
    };
    if (navigator.clipboard) void navigator.clipboard.writeText(url).then(() => done(true)).catch(() => done(false));
    else done(false);
  };

  const tabBtn = (id: Tab, label: string) => (
    <button
      className={`px-3 py-2 ${tab === id ? "bg-sky-700 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300"}`}
      onClick={() => {
        setTab(id);
        if (id === "trending") void loadTrending();
        if (id === "search") setTracks(null);
      }}
    >
      {label}</button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <audio
        ref={audioRef}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={handleEnded}
        onTimeUpdate={(e) => setProg({ cur: e.currentTarget.currentTime, dur: e.currentTarget.duration || 0 })}
        onLoadedMetadata={(e) => setProg({ cur: e.currentTarget.currentTime, dur: e.currentTarget.duration || 0 })}
        onDurationChange={(e) => setProg((p) => ({ ...p, dur: e.currentTarget.duration || 0 }))}
      />
      <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
        <div className="flex flex-wrap overflow-hidden rounded-lg border border-white/10 text-sm">
          {tabBtn("trending", tr("人気"))}
          {tabBtn("search", tr("検索"))}
          {tabBtn("favorites", tr("お気に入り"))}
          {tabBtn("history", tr("履歴"))}
        </div>
        {tab === "search" && (
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(e) => { e.preventDefault(); void runSearch(); }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("曲名・アーティストを検索…")}
              className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-sky-500"
            />
            <button type="submit" className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
              {tr("検索")}</button>
          </form>
        )}
      </div>
      {tab === "trending" && (
        <div className="mt-2 flex flex-wrap gap-1">
          {GENRES.map((g) => (
            <button key={g.value} className={`rounded-full px-2.5 py-1 text-xs ${genre === g.value ? "bg-sky-600 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300"}`}
              onClick={() => { setGenre(g.value); void loadTrending(g.value); }}>
              {g.label}</button>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>{tr("並び替え")}:</span>
        {([["api", tr("おすすめ順")], ["plays", tr("再生数順")], ["title", tr("タイトル順")], ["duration", tr("長い順")]] as [SortMode, string][]).map(([m, label]) => (
          <button key={m} className={`rounded px-2 py-1 ${sort === m ? "bg-sky-700 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300"}`} onClick={() => setSort(m)}>{label}</button>
        ))}
        <span className="ml-auto">{displayList.length} {tr("曲")}</span>
      </div>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        {(tab === "trending" || tab === "search") && error ? (
          <div className="mx-auto my-6 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
            {error}
            <div>
              <button className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-slate-800 dark:text-slate-100 hover:bg-slate-600" onClick={() => { if (tab === "search") void runSearch(); else void loadTrending(); }}>
                {tr("再試行")}</button>
            </div>
          </div>
        ) : (tab === "trending" || tab === "search") && tracks === null ? (
          <p className="py-8 text-center text-sm text-slate-500">{tab === "search" ? tr("曲名・アーティストで検索してください") : tr("読み込み中…")}</p>
        ) : displayList.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            {tab === "favorites" ? <I18nText jp={"お気に入りはまだありません。曲の [[icon:heart]] を押すとここに集まります。"} /> : tab === "history" ? tr("再生履歴はまだありません。") : tr("見つかりませんでした")}
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {displayList.map((t) => {
              const id = trackId(t);
              const active = id === currentId;
              return (
                <div
                  key={id || t.title}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left ${active ? "bg-sky-600/30 ring-1 ring-sky-500/50" : "bg-white/5 hover:bg-white/10"}`}
                  onClick={() => togglePlay(t)}
                >
                  {t.artwork?.["150x150"] ? (
                    <img src={t.artwork["150x150"]} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-slate-700 text-lg"><LucideGlyph name="music" size={18} color="#ffffff" /></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{t.title}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {t.user?.name ?? t.user?.handle ?? ""}
                      {t.genre ? tr(" ・ {t.genre}", { "t.genre": t.genre }) : ""}
                      {t.play_count !== undefined ? tr(" ・ {plays}", { "plays": fmtNum(t.play_count) }) : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{fmtDur(t.duration)}</span>
                  <button className={`shrink-0 px-1 text-base ${isFav(id) ? "text-rose-400" : "text-slate-500"}`} title={tr("お気に入り")}
                    onClick={(e) => { e.stopPropagation(); toggleFav(t); }}>
                    <LucideGlyph name="heart" size={15} color={isFav(id) ? "#e11d48" : "#94a3b8"} /></button>
                  <button className="shrink-0 px-1 text-xs text-slate-500 dark:text-slate-400" title={tr("リンクをコピー")}
                    onClick={(e) => { e.stopPropagation(); copyLink(t); }}>
                    <LucideGlyph name="link" size={14} /></button>
                  <span className="flex w-6 shrink-0 items-center justify-center">{active && playing ? <LucideGlyph name="pause" size={14} /> : <LucideGlyph name="play" size={14} />}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {current && (
        <div className="mt-2 flex flex-col gap-1 rounded-lg bg-black/40 px-3 py-2">
          <div className="flex items-center gap-2">
            <button className="shrink-0 rounded-full bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600" onClick={() => step(-1)}><LucideGlyph name="skip-back" size={14} /></button>
            <button
              className="shrink-0 rounded-full bg-sky-600 px-4 py-1.5 text-sm font-medium hover:bg-sky-500"
              onClick={() => togglePlay(current)}
            >
              {playing ? tr("一時停止") : tr("再生")}</button>
            <button className="shrink-0 rounded-full bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600" onClick={() => step(1)}><LucideGlyph name="skip-forward" size={14} /></button>
            <span className="min-w-0 flex-1 truncate text-sm">
              <span className="inline-flex items-center gap-1">{playing ? <LucideGlyph name="play" size={12} /> : <LucideGlyph name="pause" size={12} />} {current.title}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400"> — {current.user?.name ?? ""}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] tabular-nums text-slate-400">
            <span className="w-9 shrink-0 text-right">{fmtDur(Math.floor(prog.cur))}</span>
            <input
              type="range"
              min={0}
              max={prog.dur > 0 ? prog.dur : 0}
              step={0.5}
              value={Math.min(prog.cur, prog.dur || 0)}
              disabled={!(prog.dur > 0)}
              aria-label={tr("再生位置")}
              className="min-w-0 flex-1 disabled:opacity-40"
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                const audio = audioRef.current;
                if (audio && Number.isFinite(v)) { audio.currentTime = v; setProg((p) => ({ ...p, cur: v })); }
              }}
            />
            <span className="w-9 shrink-0">{prog.dur > 0 ? fmtDur(Math.floor(prog.dur)) : fmtDur(current.duration)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <button className={`rounded px-2 py-1 ${shuffle ? "bg-sky-700 text-white" : "bg-white/5"}`} onClick={() => setShuffle((s) => !s)}>{<I18nText jp={"シャッフル"} />}</button>
            <button className="rounded bg-white/5 px-2 py-1" onClick={() => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"))}>
              {repeat === "off" ? <I18nText jp={"リピートなし"} /> : repeat === "all" ? tr("全曲リピート") : tr("1曲リピート")}</button>
            <label className="flex items-center gap-1">{tr("速度")}
              <select className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-1 text-slate-700 dark:text-slate-200" value={speed} onChange={(e) => setSpeed(parseFloat(e.target.value))}>
                {[0.75, 1, 1.25, 1.5, 2].map((v) => <option key={v} value={v}>{v}×</option>)}
              </select></label>
            <label className="flex items-center gap-1">{tr("音量")}
              <input type="range" min={0} max={100} value={Math.round(volume * 100)} onChange={(e) => setVolume(parseInt(e.target.value) / 100)} className="w-20" /></label>
            <label className="flex items-center gap-1">{tr("スリープ")}
              <select className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-1 text-slate-700 dark:text-slate-200" value={sleepMin} onChange={(e) => setSleepMin(parseInt(e.target.value))}>
                <option value={0}>{tr("オフ")}</option><option value={15}>15{tr("分")}</option><option value={30}>30{tr("分")}</option><option value={60}>60{tr("分")}</option>
              </select></label>
            {copied && <span className="text-emerald-300">{copied}</span>}
          </div>
          {nextTrack && <div className="truncate text-[11px] text-slate-500">{tr("次")} : {nextTrack.title}</div>}
        </div>
      )}
      {tab === "history" && history.length > 0 && (
        <button className="mt-2 self-start rounded bg-slate-700 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-600" onClick={() => setHistory([])}>
          {tr("履歴を全て消す")}</button>
      )}
      {tab === "favorites" && favs.length > 0 && (
        <button className="mt-2 self-start rounded bg-slate-700 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-600" onClick={() => setFavs([])}>
          {tr("お気に入りを全て消す")}</button>
      )}
      <p className="mt-2 text-[11px] text-slate-500">{tr("曲は Audius（分散型音楽プラットフォーム）の公開APIからストリーミング再生しています。")}</p>
    </div>
  );
}

/* ---------------- Original synth (kept) ---------------- */

interface Track {
  title: string;
  type: OscillatorType;
  notes: Array<[number, number]>;
}

const N = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A3: 220, E3: 164.81, G3: 196,
};

const TRACKS: Track[] = [
  {
    title: "Morning Loop",
    type: "sine",
    notes: [[N.C4, .4], [N.E4, .4], [N.G4, .4], [N.C5, .4], [N.G4, .4], [N.E4, .4], [N.A3, .4], [N.C4, .4]],
  },
  {
    title: "Arpeggio Drive",
    type: "square",
    notes: [[N.A3, .22], [N.C4, .22], [N.E4, .22], [N.A4, .22], [N.E4, .22], [N.C4, .22], [N.A3, .22], [N.E3, .22], [N.G3, .22], [N.C4, .22], [N.E4, .22], [N.G4, .22]],
  },
  {
    title: "Night Walk",
    type: "triangle",
    notes: [[N.E4, .6], [N.D4, .3], [N.C4, .6], [N.A3, .6], [N.G3, .9], [N.E3, .6], [N.G3, .3], [N.A3, 1.2]],
  },
];

function SynthPlayer() {
  const [trackIdx, setTrackIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useLocal("webos.music.synthVol.v1", 0.4);
  const [notePos, setNotePos] = useState(-1);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const stopFlag = useRef(false);

  const stop = () => {
    stopFlag.current = true;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setPlaying(false);
    setNotePos(-1);
  };

  const play = () => {
    stop();
    stopFlag.current = false;
    const track = TRACKS[trackIdx];
    const ctx = ctxRef.current ?? new AudioContext();
    ctxRef.current = ctx;
    void ctx.resume();
    const gain = gainRef.current ?? ctx.createGain();
    if (!gainRef.current) {
      gain.connect(ctx.destination);
      gainRef.current = gain;
    }
    gain.gain.value = volume;
    setPlaying(true);

    let i = 0;
    const step = () => {
      if (stopFlag.current) return;
      if (i >= track.notes.length) {
        setPlaying(false);
        setNotePos(-1);
        return;
      }
      const [freq, dur] = track.notes[i];
      setNotePos(i);
      const osc = ctx.createOscillator();
      osc.type = track.type;
      osc.frequency.value = freq;
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.9, ctx.currentTime);
      og.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + dur);
      osc.connect(og);
      og.connect(gain);
      osc.start();
      osc.stop(ctx.currentTime + dur);
      i += 1;
      timerRef.current = window.setTimeout(step, dur * 1000);
    };
    step();
  };

  useEffect(() => {
    if (gainRef.current && ctxRef.current) gainRef.current.gain.value = volume;
  }, [volume]);

  useEffect(() => stop, []);

  const track = TRACKS[trackIdx];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 space-y-1">
        {TRACKS.map((t, i) => (
          <button
            key={t.title}
            className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
              i === trackIdx ? "bg-sky-600/70" : "bg-white/5 hover:bg-white/10"
            }`}
            onClick={() => {
              stop();
              setTrackIdx(i);
            }}
          >
            <span>{i === trackIdx && playing ? <LucideGlyph name="play" size={13} /> : <LucideGlyph name="music" size={13} />}</span>
            {t.title}
            <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{t.type}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex h-10 items-end gap-1 rounded-lg bg-black/30 p-2">
        {track.notes.map((_, i) => (
          <div
            key={i}
            className={`flex-1 rounded-sm transition-all ${i === notePos ? "bg-sky-400" : "bg-white/15"}`}
            style={{ height: `${30 + ((i * 37) % 60)}%` }}
          />
        ))}
      </div>

      <div className="mt-auto flex items-center gap-3">
        <button
          className="rounded-full bg-sky-600 px-6 py-2.5 font-medium hover:bg-sky-500"
          onClick={playing ? stop : play}
        >
          {playing ? <I18nText jp={"停止"} /> : <I18nText jp={"再生"} />}
        </button>
        <label className="flex flex-1 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          {tr("音量")}<input
            type="range"
            min={0}
            max={1}
            step={0.01}
            className="flex-1"
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
        </label>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{tr("WebAudio の簡易シンセでその場で合成しています（音源ファイルなし）。")}</p>
    </div>
  );
}

/* ---------------- Root ---------------- */

export default function MusicApp() {
  const [mode, setMode] = useState<"audius" | "synth">("audius");
  return (
    <div className="flex h-full flex-col bg-slate-50 dark:bg-slate-900 p-4 text-slate-800 dark:text-slate-100">
      <div className="mb-3 flex items-center gap-2">
        <h1 className="text-base font-bold">{<I18nText jp={"音楽"} />}</h1>
        <div className="ml-auto flex overflow-hidden rounded-lg border border-white/10 text-xs">
          <button
            className={`px-3 py-1.5 ${mode === "audius" ? "bg-sky-700 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300"}`}
            onClick={() => setMode("audius")}
          >
            Audius
          </button>
          <button
            className={`px-3 py-1.5 ${mode === "synth" ? "bg-sky-700 text-white" : "bg-white/5 text-slate-600 dark:text-slate-300"}`}
            onClick={() => setMode("synth")}
          >
            {tr("シンセ")}</button>
        </div>
      </div>
      {mode === "audius" ? <AudiusBrowser /> : <SynthPlayer />}
    </div>
  );
}
