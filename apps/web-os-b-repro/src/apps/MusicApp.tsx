import { useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "../lib/phoneLayout";

/**
 * Music — upgraded to a REAL music app (2026-11-26): browse and play
 * actual tracks via the Audius public API (keyless, CORS `*`,
 * measured 2026-11-26). Trending list + search; playback streams the
 * full track from Audius content nodes through an <audio> element.
 * The original WebAudio synth player is kept as the 「シンセ」 tab —
 * nothing was removed. On API errors the app says so and offers
 * retry (never a silent blank).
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
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return String(n);
}

/* ---------------- Audius browser ---------------- */

function AudiusBrowser() {
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<"trending" | "search">("trending");
  const [tracks, setTracks] = useState<AudiusTrack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadTrending = async () => {
    setError(null);
    setTracks(null);
    try {
      const data = await audius<{ data: AudiusTrack[] }>("/v1/tracks/trending?limit=24");
      setTracks(data.data ?? []);
    } catch {
      setError("曲を読み込めませんでした（通信エラー）。");
    }
  };

  useEffect(() => {
    void loadTrending();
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
      setError("検索できませんでした（通信エラー）。");
    }
  };

  const togglePlay = (t: AudiusTrack) => {
    const id = trackId(t);
    const audio = audioRef.current;
    if (!audio || !id) return;
    if (currentId === id) {
      if (playing) {
        audio.pause();
      } else {
        void audio.play().catch(() => {});
      }
      return;
    }
    setCurrentId(id);
    audio.src = `${API_HOSTS[0]}/v1/tracks/${encodeURIComponent(id)}/stream`;
    void audio.play().catch(() => setError("再生できませんでした（通信エラー）。"));
  };

  const current = tracks?.find((t) => trackId(t) === currentId) ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <audio
        ref={audioRef}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className={`flex gap-2 ${phone ? "flex-col" : "flex-row items-center"}`}>
        <div className="flex overflow-hidden rounded-lg border border-white/10 text-sm">
          <button
            className={`px-3 py-2 ${tab === "trending" ? "bg-sky-700 text-white" : "bg-white/5 text-slate-300"}`}
            onClick={() => { setTab("trending"); void loadTrending(); }}
          >
            🔥 人気
          </button>
          <button
            className={`px-3 py-2 ${tab === "search" ? "bg-sky-700 text-white" : "bg-white/5 text-slate-300"}`}
            onClick={() => setTab("search")}
          >
            🔍 検索
          </button>
        </div>
        {tab === "search" && (
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(e) => { e.preventDefault(); void runSearch(); }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="曲名・アーティストを検索…"
              className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-sky-500"
            />
            <button type="submit" className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500">
              検索
            </button>
          </form>
        )}
      </div>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <div className="mx-auto my-6 max-w-md rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-center text-sm text-red-200">
            {error}
            <div>
              <button className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-slate-100 hover:bg-slate-600" onClick={() => void loadTrending()}>
                再試行
              </button>
            </div>
          </div>
        ) : tracks === null ? (
          <p className="py-8 text-center text-sm text-slate-500">読み込み中…</p>
        ) : tracks.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">見つかりませんでした</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {tracks.map((t) => {
              const id = trackId(t);
              const active = id === currentId;
              return (
                <button
                  key={id || t.title}
                  className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-left ${active ? "bg-sky-600/30 ring-1 ring-sky-500/50" : "bg-white/5 hover:bg-white/10"}`}
                  onClick={() => togglePlay(t)}
                >
                  {t.artwork?.["150x150"] ? (
                    <img src={t.artwork["150x150"]} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-slate-700 text-lg">🎵</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-100">{t.title}</span>
                    <span className="block truncate text-xs text-slate-400">
                      {t.user?.name ?? t.user?.handle ?? ""}
                      {t.genre ? ` ・ ${t.genre}` : ""}
                      {t.play_count !== undefined ? ` ・ ▶ ${fmtNum(t.play_count)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{fmtDur(t.duration)}</span>
                  <span className="w-6 shrink-0 text-center">{active && playing ? "⏸" : "▶️"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {current && (
        <div className="mt-2 flex items-center gap-3 rounded-lg bg-black/40 px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-sm">
            {playing ? "▶️" : "⏸"} {current.title}
            <span className="text-xs text-slate-400"> — {current.user?.name ?? ""}</span>
          </span>
          <button
            className="shrink-0 rounded-full bg-sky-600 px-4 py-1.5 text-sm font-medium hover:bg-sky-500"
            onClick={() => togglePlay(current)}
          >
            {playing ? "一時停止" : "再生"}
          </button>
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-500">曲は Audius（分散型音楽プラットフォーム）の公開APIからストリーミング再生しています。</p>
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
  const [volume, setVolume] = useState(0.4);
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
            <span>{i === trackIdx && playing ? "▶️" : "🎼"}</span>
            {t.title}
            <span className="ml-auto text-xs text-slate-400">{t.type}</span>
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
          {playing ? "⏹ 停止" : "▶ 再生"}
        </button>
        <label className="flex flex-1 items-center gap-2 text-xs text-slate-400">
          音量
          <input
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
      <p className="mt-2 text-[11px] text-slate-500">WebAudio の簡易シンセでその場で合成しています（音源ファイルなし）。</p>
    </div>
  );
}

/* ---------------- Root ---------------- */

export default function MusicApp() {
  const [mode, setMode] = useState<"audius" | "synth">("audius");
  return (
    <div className="flex h-full flex-col bg-slate-900 p-4 text-slate-100">
      <div className="mb-3 flex items-center gap-2">
        <h1 className="text-base font-bold">🎵 音楽</h1>
        <div className="ml-auto flex overflow-hidden rounded-lg border border-white/10 text-xs">
          <button
            className={`px-3 py-1.5 ${mode === "audius" ? "bg-sky-700 text-white" : "bg-white/5 text-slate-300"}`}
            onClick={() => setMode("audius")}
          >
            Audius
          </button>
          <button
            className={`px-3 py-1.5 ${mode === "synth" ? "bg-sky-700 text-white" : "bg-white/5 text-slate-300"}`}
            onClick={() => setMode("synth")}
          >
            シンセ
          </button>
        </div>
      </div>
      {mode === "audius" ? <AudiusBrowser /> : <SynthPlayer />}
    </div>
  );
}
