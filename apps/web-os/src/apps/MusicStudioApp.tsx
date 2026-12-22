import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { LucideGlyph } from "../components/AppIcon";
import { usePhoneLayout } from "../lib/phoneLayout";

import { t } from "../lib/i18n";
import "./i18n/MusicStudioApp";
import { I18nText } from "../components/I18nText";
/**
 * Music Studio — a real little DAW for Web OS.
 *
 * - Multi-track step sequencer + piano roll (melody tracks are
 *   edited on a piano roll, drum tracks as step lanes)
 * - Web Audio synth voices (4 oscillator waves with envelopes)
 *   and synthesized drums (kick / snare / hat from oscillators
 *   and filtered noise — no samples)
 * - Tempo, time signature (3/4, 4/4), 1–4 bars, loop playback
 *   with a lookahead scheduler
 * - Songs persist on the device (multiple songs)
 * - WAV export via OfflineAudioContext (the same voice code
 *   renders offline) and Standard MIDI File export
 *
 * The existing Music app (Audius playback) is a player; this is
 * a separate creation tool.
 */

/* ------------------------------------------------------------------ */
/* Model                                                               */
/* ------------------------------------------------------------------ */

type WaveKind = "square" | "triangle" | "sawtooth" | "sine";
type DrumKind = "kick" | "snare" | "hat";

interface MsTrack {
  id: string;
  name: string;
  kind: "melody" | "drum";
  wave: WaveKind;
  drum: DrumKind;
  notes: (number | null)[];
  steps: boolean[];
  volume: number;
  muted: boolean;
  solo: boolean;
  /** B10: stereo pan -1..1 (optional; older songs lack it). */
  pan?: number;
}

interface MsSong {
  id: string;
  name: string;
  bpm: number;
  beatsPerBar: 3 | 4;
  bars: number;
  /** B10: swing 0..0.5 — odd 16th steps are delayed by this fraction. */
  swing?: number;
  tracks: MsTrack[];
  updatedAt: number;
}

const SONGS_KEY = "webos.musicstudio.songs.v1";
const PREFS_KEY_MS = "webos.musicstudio.prefs.v1";
const WAVES: { id: WaveKind; label: string }[] = [
  { id: "square", label: t("矩形波（チップ風）") },
  { id: "triangle", label: t("三角波（やわらか）") },
  { id: "sawtooth", label: t("のこぎり波（太い）") },
  { id: "sine", label: t("サイン波（丸い）") },
];
const DRUMS: { id: DrumKind; label: string; gm: number }[] = [
  { id: "kick", label: t("キック"), gm: 36 },
  { id: "snare", label: t("スネア"), gm: 38 },
  { id: "hat", label: t("ハイハット"), gm: 42 },
];
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteName = (midi: number) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const PIANO_HIGH = 72; // C5
const PIANO_LOW = 48; // C3

function newId(): string {
  return `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

function totalSteps(song: Pick<MsSong, "beatsPerBar" | "bars">): number {
  return song.beatsPerBar * 4 * song.bars;
}

function blankTrack(kind: "melody" | "drum", steps: number, n: number): MsTrack {
  return {
    id: newId(),
    name: kind === "melody" ? t("メロディ{n}", { "n": n }) : t("ドラム{n}", { "n": n }),
    kind,
    wave: "triangle",
    drum: kind === "drum" ? (n % 3 === 1 ? "kick" : n % 3 === 2 ? "snare" : "hat") : "kick",
    notes: Array(steps).fill(null),
    steps: Array(steps).fill(false),
    volume: 0.8,
    muted: false,
    solo: false,
  };
}

function normalizeSong(song: MsSong): MsSong {
  const n = totalSteps(song);
  return {
    ...song,
    tracks: song.tracks.map((t) => ({
      ...t,
      notes: Array.from({ length: n }, (_, i) => t.notes[i] ?? null),
      steps: Array.from({ length: n }, (_, i) => t.steps[i] ?? false),
    })),
  };
}

function demoSong(): MsSong {
  const steps = 32;
  const mk = (
    name: string,
    kind: "melody" | "drum",
    extra: Partial<MsTrack>,
  ): MsTrack => ({
    ...blankTrack(kind, steps, 1),
    name,
    ...extra,
  });
  const melody = mk(t("メロディ"), "melody", { wave: "triangle" });
  const line: [number, number][] = [
    [0, 72], [2, 76], [4, 79], [6, 76], [8, 72], [10, 74], [12, 76],
    [16, 69], [18, 72], [20, 76], [22, 74], [24, 72], [28, 67],
  ];
  for (const [s, m] of line) melody.notes[s] = m;
  const bass = mk(t("ベース"), "melody", { wave: "sine" });
  for (const [s, m] of [[0, 48], [4, 48], [8, 48], [12, 48], [16, 45], [20, 45], [24, 43], [28, 43]] as [number, number][]) {
    bass.notes[s] = m;
  }
  const kick = mk(t("キック"), "drum", { drum: "kick" });
  for (let s = 0; s < steps; s += 4) kick.steps[s] = true;
  const snare = mk(t("スネア"), "drum", { drum: "snare" });
  for (const s of [4, 12, 20, 28]) snare.steps[s] = true;
  const hat = mk(t("ハット"), "drum", { drum: "hat", volume: 0.5 });
  for (let s = 2; s < steps; s += 4) hat.steps[s] = true;
  return normalizeSong({
    id: newId(),
    name: t("サンプル曲"),
    bpm: 112,
    beatsPerBar: 4,
    bars: 2,
    tracks: [melody, bass, kick, snare, hat],
    updatedAt: Date.now(),
  });
}

/* ------------------------------------------------------------------ */
/* Auto compose — generate a whole song from one of 30 style presets.  */
/* The result is an ordinary MsSong (melody / chords / bass / drums),  */
/* so generated songs play, edit, save and export like hand-made ones. */
/* ------------------------------------------------------------------ */

type AutoBassPat = "root" | "alt" | "eighth" | "driving" | "offbeat" | "walk" | "funk" | "sparse";
type AutoChordPat = "comp" | "arp" | "stab" | "alberti" | "pad" | "none";
type AutoDrumPat =
  | "pop" | "rock" | "punk" | "metal" | "four" | "house" | "half" | "swing"
  | "bossa" | "latin" | "funk" | "march" | "waltz" | "sparse" | "none";

interface AutoStyle {
  id: string;
  /** Dictionary key (Japanese) shown in the style picker. */
  name: string;
  bpm: [number, number];
  beats: 3 | 4;
  bars: 2 | 4;
  scale: number[];
  /** Candidate chord progressions, as scale degrees per bar. */
  progs: number[][];
  /** Candidate tonic offsets (semitones from C) for variety. */
  keys: number[];
  bass: AutoBassPat;
  chords: AutoChordPat;
  drums: AutoDrumPat;
  melWave: WaveKind;
  chordWave: WaveKind;
  /** Melody activity 0..1 — higher means denser melodies. */
  density: number;
  swing?: number;
}

const SC_MAJ = [0, 2, 4, 5, 7, 9, 11];
const SC_MIN = [0, 2, 3, 5, 7, 8, 10];
const SC_DOR = [0, 2, 3, 5, 7, 9, 10];
const SC_MAJP = [0, 2, 4, 7, 9];
const SC_MINP = [0, 2, 3, 7, 9];
const SC_BLUES = [0, 3, 5, 6, 7, 10];
const SC_HMIN = [0, 2, 3, 5, 7, 8, 11];
const SC_PHR = [0, 1, 3, 5, 7, 8, 10];
const SC_PHRD = [0, 1, 4, 5, 7, 8, 10];
const SC_MIYA = [0, 1, 5, 7, 8];
const SC_RYU = [0, 4, 5, 7, 11];

const AUTO_STYLES: AutoStyle[] = [
  { id: "pop", name: "ポップ", bpm: [96, 120], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 4, 5, 3], [0, 5, 3, 4]], keys: [0, 5, -2, 2], bass: "root", chords: "comp", drums: "pop", melWave: "triangle", chordWave: "triangle", density: 0.62 },
  { id: "rock", name: "ロック", bpm: [118, 142], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 3, 4, 4], [0, 0, 4, 3]], keys: [0, 2, -3], bass: "eighth", chords: "comp", drums: "rock", melWave: "sawtooth", chordWave: "triangle", density: 0.6 },
  { id: "punk", name: "パンク", bpm: [158, 182], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 3, 4, 4], [0, 4, 3, 4]], keys: [0, 2, 5], bass: "eighth", chords: "comp", drums: "punk", melWave: "square", chordWave: "sawtooth", density: 0.55 },
  { id: "metal", name: "メタル", bpm: [140, 168], beats: 4, bars: 4, scale: SC_PHR, progs: [[0, 0, 0, 1], [0, 5, 6, 0]], keys: [-2, 0, 1], bass: "driving", chords: "none", drums: "metal", melWave: "sawtooth", chordWave: "sawtooth", density: 0.8 },
  { id: "ballad", name: "バラード", bpm: [62, 80], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 5, 3, 4], [0, 4, 5, 3]], keys: [0, 3, -2], bass: "sparse", chords: "pad", drums: "sparse", melWave: "triangle", chordWave: "triangle", density: 0.4 },
  { id: "edm", name: "EDM", bpm: [122, 130], beats: 4, bars: 4, scale: SC_MIN, progs: [[0, 5, 2, 6], [0, 2, 5, 6]], keys: [0, -3, 2], bass: "driving", chords: "arp", drums: "four", melWave: "sawtooth", chordWave: "square", density: 0.55 },
  { id: "house", name: "ハウス", bpm: [120, 126], beats: 4, bars: 4, scale: SC_MIN, progs: [[0, 0, 5, 3], [0, 3, 0, 5]], keys: [0, -2, 3], bass: "offbeat", chords: "stab", drums: "house", melWave: "square", chordWave: "triangle", density: 0.45 },
  { id: "techno", name: "テクノ", bpm: [126, 135], beats: 4, bars: 4, scale: SC_MIN, progs: [[0, 0, 0, 5], [0, 6, 0, 0]], keys: [-1, 0, 2], bass: "driving", chords: "arp", drums: "four", melWave: "square", chordWave: "square", density: 0.4 },
  { id: "synthwave", name: "シンセウェーブ", bpm: [96, 116], beats: 4, bars: 4, scale: SC_MIN, progs: [[0, 5, 2, 6], [0, 6, 5, 4]], keys: [0, -3, 2], bass: "driving", chords: "pad", drums: "rock", melWave: "sawtooth", chordWave: "sawtooth", density: 0.5 },
  { id: "jazz", name: "ジャズ", bpm: [120, 160], beats: 4, bars: 4, scale: SC_MAJ, progs: [[1, 4, 0, 5], [0, 3, 1, 4]], keys: [0, 5, -2], bass: "walk", chords: "comp", drums: "swing", melWave: "triangle", chordWave: "triangle", density: 0.55, swing: 0.28 },
  { id: "blues", name: "ブルース", bpm: [88, 112], beats: 4, bars: 4, scale: SC_BLUES, progs: [[0, 0, 2, 0], [0, 2, 4, 4]], keys: [0, 3, 5], bass: "walk", chords: "comp", drums: "swing", melWave: "triangle", chordWave: "triangle", density: 0.55, swing: 0.22 },
  { id: "bossa", name: "ボサノバ", bpm: [118, 138], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 3, 1, 4], [0, 5, 1, 4]], keys: [0, 5, 2], bass: "offbeat", chords: "stab", drums: "bossa", melWave: "triangle", chordWave: "triangle", density: 0.5, swing: 0.08 },
  { id: "latin", name: "ラテン", bpm: [120, 150], beats: 4, bars: 4, scale: SC_MIN, progs: [[0, 3, 4, 4], [0, 0, 3, 4]], keys: [0, 2, -2], bass: "offbeat", chords: "stab", drums: "latin", melWave: "square", chordWave: "triangle", density: 0.6 },
  { id: "reggae", name: "レゲエ", bpm: [62, 78], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 3, 0, 4], [0, 4, 3, 3]], keys: [0, 5, -2], bass: "offbeat", chords: "stab", drums: "half", melWave: "triangle", chordWave: "triangle", density: 0.45 },
  { id: "funk", name: "ファンク", bpm: [92, 112], beats: 4, bars: 4, scale: SC_DOR, progs: [[0, 0, 3, 0], [0, 4, 0, 3]], keys: [0, -2, 2], bass: "funk", chords: "stab", drums: "funk", melWave: "square", chordWave: "triangle", density: 0.65 },
  { id: "soul", name: "ソウル／R&B", bpm: [76, 96], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 5, 1, 4], [0, 3, 5, 4]], keys: [0, 3, -2], bass: "sparse", chords: "comp", drums: "half", melWave: "triangle", chordWave: "triangle", density: 0.45, swing: 0.12 },
  { id: "lofi", name: "ローファイ", bpm: [68, 84], beats: 4, bars: 4, scale: SC_MIN, progs: [[0, 5, 3, 4], [0, 2, 5, 3]], keys: [0, -3, 2], bass: "sparse", chords: "comp", drums: "half", melWave: "triangle", chordWave: "triangle", density: 0.42, swing: 0.24 },
  { id: "ambient", name: "アンビエント", bpm: [56, 76], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 4, 5, 3], [0, 3, 4, 5]], keys: [0, 2, 5], bass: "sparse", chords: "pad", drums: "none", melWave: "sine", chordWave: "sine", density: 0.22 },
  { id: "classical", name: "クラシック", bpm: [88, 120], beats: 4, bars: 4, scale: SC_HMIN, progs: [[0, 5, 4, 0], [0, 3, 4, 0]], keys: [0, -3, 2], bass: "root", chords: "alberti", drums: "none", melWave: "triangle", chordWave: "triangle", density: 0.6 },
  { id: "waltz", name: "ワルツ", bpm: [140, 180], beats: 3, bars: 4, scale: SC_MAJ, progs: [[0, 4, 0, 4], [0, 3, 4, 0]], keys: [0, 5, -2], bass: "root", chords: "pad", drums: "waltz", melWave: "triangle", chordWave: "triangle", density: 0.5 },
  { id: "chip", name: "8bitゲーム", bpm: [128, 160], beats: 4, bars: 4, scale: SC_MAJP, progs: [[0, 4, 5, 3], [0, 3, 4, 4]], keys: [0, 2, 5], bass: "eighth", chords: "arp", drums: "pop", melWave: "square", chordWave: "square", density: 0.7 },
  { id: "rpg", name: "RPG冒険", bpm: [104, 128], beats: 4, bars: 4, scale: SC_DOR, progs: [[0, 6, 5, 4], [0, 2, 3, 4]], keys: [0, -2, 3], bass: "root", chords: "comp", drums: "march", melWave: "square", chordWave: "triangle", density: 0.55 },
  { id: "wafu", name: "和風", bpm: [72, 96], beats: 4, bars: 4, scale: SC_MIYA, progs: [[0, 0, 3, 0], [0, 2, 0, 0]], keys: [0, 2, -3], bass: "sparse", chords: "pad", drums: "none", melWave: "triangle", chordWave: "sine", density: 0.35 },
  { id: "enka", name: "演歌", bpm: [66, 88], beats: 4, bars: 4, scale: SC_MINP, progs: [[0, 2, 3, 0], [0, 3, 2, 0]], keys: [0, -3, 2], bass: "sparse", chords: "pad", drums: "sparse", melWave: "triangle", chordWave: "triangle", density: 0.38 },
  { id: "okinawa", name: "沖縄", bpm: [92, 120], beats: 4, bars: 4, scale: SC_RYU, progs: [[0, 2, 3, 2], [0, 3, 2, 0]], keys: [0, 5, -2], bass: "root", chords: "comp", drums: "pop", melWave: "triangle", chordWave: "triangle", density: 0.55 },
  { id: "celtic", name: "ケルト", bpm: [120, 150], beats: 3, bars: 4, scale: SC_DOR, progs: [[0, 6, 0, 4], [0, 3, 6, 4]], keys: [0, 2, 5], bass: "root", chords: "comp", drums: "waltz", melWave: "sawtooth", chordWave: "triangle", density: 0.7 },
  { id: "oriental", name: "オリエンタル", bpm: [84, 112], beats: 4, bars: 4, scale: SC_PHRD, progs: [[0, 0, 1, 0], [0, 4, 0, 6]], keys: [-2, 0, 1], bass: "eighth", chords: "pad", drums: "pop", melWave: "square", chordWave: "triangle", density: 0.6 },
  { id: "country", name: "カントリー", bpm: [108, 132], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 3, 4, 0], [0, 4, 3, 4]], keys: [0, 5, 2], bass: "alt", chords: "comp", drums: "pop", melWave: "triangle", chordWave: "triangle", density: 0.55 },
  { id: "gospel", name: "ゴスペル", bpm: [84, 108], beats: 4, bars: 4, scale: SC_MAJ, progs: [[0, 3, 1, 4], [0, 5, 3, 4]], keys: [0, 3, -2], bass: "walk", chords: "comp", drums: "pop", melWave: "triangle", chordWave: "triangle", density: 0.55, swing: 0.1 },
  { id: "cinematic", name: "シネマティック", bpm: [64, 88], beats: 4, bars: 4, scale: SC_HMIN, progs: [[0, 5, 2, 4], [0, 2, 5, 4]], keys: [0, -3, 2], bass: "sparse", chords: "pad", drums: "sparse", melWave: "sawtooth", chordWave: "triangle", density: 0.4 },
];

/** Midi note for a scale degree (degrees wrap across octaves). */
function autoDegMidi(root: number, scale: number[], deg: number): number {
  const len = scale.length;
  const oct = Math.floor(deg / len);
  const idx = ((deg % len) + len) % len;
  return root + oct * 12 + scale[idx];
}

function autoFold(midi: number, lo: number, hi: number): number {
  let m = midi;
  while (m > hi) m -= 12;
  while (m < lo) m += 12;
  return m;
}

function autoPick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function autoChance(p: number): boolean {
  return Math.random() < p;
}

function generateAutoSong(style: AutoStyle): MsSong {
  const bpm = Math.round(style.bpm[0] + Math.random() * (style.bpm[1] - style.bpm[0]));
  const beats = style.beats;
  const bars = style.bars;
  const spb = beats * 4; // steps per bar (16th notes)
  const total = spb * bars;
  const scale = style.scale;
  const len = scale.length;
  const tonic = 48 + autoPick(style.keys);
  const prog = autoPick(style.progs);
  const chordDeg = (bar: number) => prog[bar % prog.length];
  const chordTones = (bar: number): number[] => {
    const d = chordDeg(bar);
    return [0, 2, 4].map((k) => autoFold(autoDegMidi(tonic + 12, scale, d + k), 53, 68));
  };
  const bassRoot = (bar: number) => autoFold(autoDegMidi(tonic, scale, chordDeg(bar)), 40, 50);
  const bassTone = (bar: number, degOff: number) =>
    autoFold(autoDegMidi(tonic, scale, chordDeg(bar) + degOff), 40, 52);

  /* ---- melody: a random walk that leans on chord tones ---- */
  const melNotes: (number | null)[] = Array(total).fill(null);
  {
    let deg = len + autoPick([0, 2, 4]); // start on a chord tone
    for (let s = 0; s < total; s++) {
      const bar = Math.floor(s / spb);
      const inBar = s % spb;
      const beatPos = inBar % 4;
      let p: number;
      if (inBar === 0) p = 0.97;
      else if (beatPos === 0) p = 0.92;
      else if (beatPos === 2) p = style.density;
      else if (beatPos % 2 === 0) p = style.density * 0.75;
      else p = style.density * 0.32;
      if (inBar >= spb - 2 && bar < bars - 1) p *= 0.55; // breathe at bar ends
      if (!autoChance(p)) continue;
      const d = chordDeg(bar);
      const rel = (((deg - d) % len) + len) % len;
      if (beatPos === 0 && rel !== 0 && rel !== 2 && rel !== 4 && autoChance(0.7)) {
        // Snap to the nearest chord-tone degree.
        const opts = [0, 2, 4].map((k) => d + k + len * Math.round((deg - (d + k)) / len));
        deg = opts.reduce((a, b) => (Math.abs(b - deg) < Math.abs(a - deg) ? b : a), opts[0]);
      } else if (Math.random() < 0.08) {
        deg += autoPick([-4, -3, 3, 4]);
      } else {
        deg += autoPick([-2, -1, -1, 0, 1, 1, 2]);
      }
      if (deg < len - 2) deg = len - 2 + autoPick([0, 1, 2]);
      if (deg > 2 * len + 2) deg = 2 * len + 2 - autoPick([0, 1, 2]);
      melNotes[s] = autoFold(autoDegMidi(tonic + 12, scale, deg - len), 57, 72);
    }
    // Resolve the final note to the tonic.
    for (let s = total - 1; s >= 0; s--) {
      if (melNotes[s] != null) {
        melNotes[s] = autoFold(tonic + 12, 57, 72);
        break;
      }
    }
  }

  /* ---- bass ---- */
  const bassNotes: (number | null)[] = Array(total).fill(null);
  const putBass = (bar: number, off: number, midi: number) => {
    if (off < spb) bassNotes[bar * spb + off] = midi;
  };
  for (let bar = 0; bar < bars; bar++) {
    const R = bassRoot(bar);
    const F = bassTone(bar, 4);
    const T = bassTone(bar, 2);
    switch (style.bass) {
      case "root":
        if (beats === 3) {
          putBass(bar, 0, R);
          if (autoChance(0.3)) putBass(bar, 8, F);
        } else {
          for (let b = 0; b < beats; b++) putBass(bar, b * 4, R);
          if (autoChance(0.35)) putBass(bar, 14, R);
        }
        break;
      case "alt":
        for (let b = 0; b < beats; b++) putBass(bar, b * 4, b % 2 === 0 ? R : F);
        break;
      case "eighth":
        for (let o = 0; o < spb; o += 2) putBass(bar, o, R);
        if (autoChance(0.4)) putBass(bar, spb - 2, F);
        break;
      case "driving":
        for (let o = 0; o < spb; o += 2) putBass(bar, o, R);
        break;
      case "offbeat":
        putBass(bar, 0, R);
        if (beats === 4) {
          putBass(bar, 6, R);
          putBass(bar, 8, R);
          putBass(bar, 14, autoChance(0.5) ? F : R);
        } else {
          putBass(bar, 4, F);
          putBass(bar, 8, R);
        }
        break;
      case "walk": {
        const line = [R, T, F, bassTone(bar, 6)];
        for (let b = 0; b < beats; b++) putBass(bar, b * 4, line[b % line.length]);
        break;
      }
      case "funk": {
        const pat: [number, number][] = [[0, R], [3, R], [6, F], [8, R], [11, R], [14, T]];
        putBass(bar, 0, R);
        for (const [off, m] of pat) if (autoChance(0.85)) putBass(bar, off, m);
        break;
      }
      case "sparse":
        putBass(bar, 0, R);
        if (autoChance(0.6)) putBass(bar, Math.floor(spb / 2), autoChance(0.5) ? F : R);
        break;
    }
  }

  /* ---- chords (single-note comping, like the built-in chord tool) ---- */
  const chordNotes: (number | null)[] = Array(total).fill(null);
  if (style.chords !== "none") {
    for (let bar = 0; bar < bars; bar++) {
      const tones = chordTones(bar);
      const put = (off: number, toneIdx: number) => {
        if (off < spb) chordNotes[bar * spb + off] = tones[toneIdx % tones.length];
      };
      switch (style.chords) {
        case "comp":
          for (let b = 0; b < beats; b++) put(b * 4, [0, 1, 2, 1][b % 4]);
          if (beats === 4 && autoChance(0.3)) put(14, 0);
          break;
        case "arp": {
          let k = 0;
          for (let o = 0; o < spb; o += 2) { put(o, [0, 1, 2, 1][k % 4]); k++; }
          break;
        }
        case "stab":
          if (beats === 4) { put(2, 0); put(6, 1); put(10, 2); put(14, 1); }
          else { put(4, 0); put(8, 1); }
          break;
        case "alberti": {
          let k = 0;
          for (let o = 0; o < spb; o += 2) { put(o, [0, 2, 1, 2][k % 4]); k++; }
          break;
        }
        case "pad":
          put(0, 0);
          if (beats === 3) { put(4, 1); put(8, 2); }
          else put(8, autoPick([1, 2]));
          break;
      }
    }
  }

  /* ---- drums ---- */
  const kick: boolean[] = Array(total).fill(false);
  const snare: boolean[] = Array(total).fill(false);
  const hat: boolean[] = Array(total).fill(false);
  const on = (arr: boolean[], bar: number, offs: number[], p = 1) => {
    for (const o of offs) if (o < spb && autoChance(p)) arr[bar * spb + o] = true;
  };
  for (let bar = 0; bar < bars; bar++) {
    switch (style.drums) {
      case "pop":
        on(kick, bar, [0, 8]); on(kick, bar, [10], 0.25);
        on(snare, bar, [4, 12]);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.9);
        break;
      case "rock":
        on(kick, bar, [0, 8]); on(kick, bar, [11], 0.3);
        on(snare, bar, [4, 12]);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.95);
        break;
      case "punk":
        on(kick, bar, [0, 4, 8, 12]);
        on(snare, bar, [4, 12]);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.95);
        break;
      case "metal":
        for (let o = 0; o < spb; o += 2) on(kick, bar, [o], 0.95);
        on(snare, bar, [4, 12]);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.4);
        break;
      case "four":
        on(kick, bar, [0, 4, 8, 12]);
        on(snare, bar, [4, 12]);
        on(hat, bar, [2, 6, 10, 14], 0.9);
        break;
      case "house":
        on(kick, bar, [0, 4, 8, 12]);
        on(snare, bar, [4, 12]);
        on(hat, bar, [2, 6, 10, 14], 0.95);
        on(hat, bar, [0, 4, 8, 12], 0.35);
        break;
      case "half":
        on(kick, bar, [0]); on(kick, bar, [8], 0.6); on(kick, bar, [10], 0.4);
        on(snare, bar, [8]);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.8);
        on(hat, bar, [7, 15], 0.2);
        break;
      case "swing":
        on(kick, bar, [0]);
        on(snare, bar, [7, 14], 0.5); on(snare, bar, [4, 12], 0.25);
        on(hat, bar, [0, 4, 8, 12]); on(hat, bar, [6, 14], 0.6);
        break;
      case "bossa":
        on(kick, bar, [0, 10]); on(kick, bar, [6], 0.35);
        on(snare, bar, [0, 3, 6, 10, 12], 0.8);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.85);
        break;
      case "latin":
        on(kick, bar, [0, 8]); on(kick, bar, [6, 14], 0.5);
        on(snare, bar, [4, 12]); on(snare, bar, [7, 15], 0.4);
        for (let o = 0; o < spb; o++) on(hat, bar, [o], 0.5);
        break;
      case "funk":
        on(kick, bar, [0, 10]); on(kick, bar, [8], 0.4);
        on(snare, bar, [4, 12]); on(snare, bar, [7, 15], 0.3);
        for (let o = 0; o < spb; o++) on(hat, bar, [o], 0.65);
        break;
      case "march":
        on(kick, bar, [0, 8]);
        on(snare, bar, [4, 12]);
        for (let o = 0; o < spb; o += 2) on(hat, bar, [o], 0.8);
        break;
      case "waltz":
        on(kick, bar, [0]);
        on(hat, bar, [4, 8], 0.85);
        on(snare, bar, [4, 8], 0.35);
        break;
      case "sparse":
        on(kick, bar, [0]);
        on(snare, bar, [Math.floor(spb / 2)]);
        on(hat, bar, [0, 4, 8, 12], 0.45);
        break;
      case "none":
        break;
    }
  }

  const mkTrack = (name: string, kind: "melody" | "drum", extra: Partial<MsTrack>): MsTrack => ({
    ...blankTrack(kind, total, 1),
    name,
    ...extra,
  });
  const tracks: MsTrack[] = [
    mkTrack(t("メロディ"), "melody", { wave: style.melWave, notes: melNotes, volume: 0.8 }),
  ];
  if (style.chords !== "none") {
    tracks.push(mkTrack(t("コード"), "melody", { wave: style.chordWave, notes: chordNotes, volume: 0.5, pan: -0.2 }));
  }
  tracks.push(mkTrack(t("ベース"), "melody", { wave: "sine", notes: bassNotes, volume: 0.85 }));
  if (style.drums !== "none") {
    tracks.push(mkTrack(t("キック"), "drum", { drum: "kick", steps: kick, volume: 0.9 }));
    tracks.push(mkTrack(t("スネア"), "drum", { drum: "snare", steps: snare, volume: 0.8 }));
    tracks.push(mkTrack(t("ハット"), "drum", { drum: "hat", steps: hat, volume: 0.45, pan: 0.15 }));
  }
  return normalizeSong({
    id: newId(),
    name: t("{style}（自動作成）", { "style": t(style.name) }),
    bpm,
    beatsPerBar: beats,
    bars,
    ...(style.swing ? { swing: style.swing } : {}),
    tracks,
    updatedAt: Date.now(),
  });
}

function loadSongs(): MsSong[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SONGS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (s): s is MsSong =>
          !!s &&
          typeof s === "object" &&
          typeof (s as MsSong).id === "string" &&
          Array.isArray((s as MsSong).tracks),
      )
      .map((s) => normalizeSong({ ...s, bpm: s.bpm || 112, beatsPerBar: s.beatsPerBar === 3 ? 3 : 4, bars: s.bars || 1 }));
  } catch {
    return [];
  }
}

function saveSongs(list: MsSong[]) {
  try {
    localStorage.setItem(SONGS_KEY, JSON.stringify(list));
  } catch {
    /* quota */
  }
}

/* ------------------------------------------------------------------ */
/* Voices (work on any BaseAudioContext — live or offline)             */
/* ------------------------------------------------------------------ */

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buf);
  }
  return buf;
}

function midiFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function panned(ctx: BaseAudioContext, out: AudioNode, pan: number): AudioNode {
  if (!pan) return out;
  try {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(out);
    return p;
  } catch {
    return out;
  }
}

function playNote(
  ctx: BaseAudioContext,
  out: AudioNode,
  midi: number,
  t: number,
  dur: number,
  wave: WaveKind,
  vol: number,
  pan = 0,
) {
  out = panned(ctx, out, pan);
  const osc = ctx.createOscillator();
  osc.type = wave;
  osc.frequency.value = midiFreq(midi);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 4200;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol * 0.35), t + Math.min(dur, 0.18));
  g.gain.setValueAtTime(Math.max(0.001, vol * 0.35), t + Math.max(0, dur - 0.03));
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(filter).connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function playDrum(
  ctx: BaseAudioContext,
  out: AudioNode,
  kind: DrumKind,
  t: number,
  vol: number,
  pan = 0,
) {
  out = panned(ctx, out, pan);
  if (kind === "kick") {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.26);
    return;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  if (kind === "snare") {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1800;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    noise.connect(bp).connect(g).connect(out);
    noise.start(t);
    noise.stop(t + 0.15);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = 190;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(vol * 0.5, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g2).connect(out);
    osc.start(t);
    osc.stop(t + 0.1);
    return;
  }
  // hat
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 7600;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol * 0.55, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  noise.connect(hp).connect(g).connect(out);
  noise.start(t);
  noise.stop(t + 0.07);
}

function audibleTracks(song: MsSong): MsTrack[] {
  const anySolo = song.tracks.some((t) => t.solo);
  return song.tracks.filter((t) => (anySolo ? t.solo : !t.muted));
}

function scheduleStep(
  ctx: BaseAudioContext,
  out: AudioNode,
  song: MsSong,
  step: number,
  t: number,
  stepDur: number,
  opts?: { metronome?: boolean },
) {
  if (opts?.metronome && step % 4 === 0) {
    playDrum(ctx, out, "hat", t, step % 16 === 0 ? 0.5 : 0.28);
  }
  for (const track of audibleTracks(song)) {
    if (track.kind === "drum") {
      if (track.steps[step]) playDrum(ctx, out, track.drum, t, track.volume, track.pan ?? 0);
    } else {
      const midi = track.notes[step];
      if (midi != null) {
        const isBass = track.wave === "sine";
        playNote(ctx, out, midi, t, stepDur * (isBass ? 1.9 : 0.92), track.wave, track.volume * 0.6, track.pan ?? 0);
      }
    }
  }
}

function swingOffset(song: MsSong, step: number, stepDur: number): number {
  const sw = song.swing ?? 0;
  return step % 2 === 1 ? sw * stepDur : 0;
}

/* ------------------------------------------------------------------ */
/* WAV + MIDI export                                                   */
/* ------------------------------------------------------------------ */

function audioBufferToWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const length = buffer.length * channels * 2 + 44;
  const ab = new ArrayBuffer(length);
  const v = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, length - 8, true);
  writeStr(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, buffer.sampleRate, true);
  v.setUint32(28, buffer.sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, "data");
  v.setUint32(40, length - 44, true);
  const chans: Float32Array[] = [];
  for (let c = 0; c < channels; c++) chans.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      v.setInt16(off, s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function vlq(value: number): number[] {
  const bytes = [value & 0x7f];
  value >>= 7;
  while (value > 0) {
    bytes.unshift((value & 0x7f) | 0x80);
    value >>= 7;
  }
  return bytes;
}

function songToMidi(song: MsSong): Blob {
  const PPQ = 96;
  const stepTicks = PPQ / 4;
  const n = totalSteps(song);
  const chunks: number[][] = [];
  // Conductor track: tempo + time signature.
  const usPerQuarter = Math.round(60_000_000 / song.bpm);
  const conductor: number[] = [
    0x00, 0xff, 0x51, 0x03,
    (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff,
    0x00, 0xff, 0x58, 0x04, song.beatsPerBar, 2, 24, 8,
    0x00, 0xff, 0x2f, 0x00,
  ];
  chunks.push(conductor);
  let nextChannel = 0;
  for (const track of song.tracks) {
    const events: { tick: number; bytes: number[] }[] = [];
    if (track.kind === "melody") {
      // One MIDI channel per melody track; channel 9 is drums.
      let chan = nextChannel++;
      if (chan === 9) chan = nextChannel++;
      for (let s = 0; s < n; s++) {
        const midi = track.notes[s];
        if (midi == null) continue;
        const vel = Math.max(1, Math.min(127, Math.round(track.volume * 110)));
        const len = track.wave === "sine" ? stepTicks * 2 - 2 : stepTicks - 2;
        events.push({ tick: s * stepTicks, bytes: [0x90 | chan, midi, vel] });
        events.push({ tick: s * stepTicks + len, bytes: [0x80 | chan, midi, 0] });
      }
    } else {
      const gm = DRUMS.find((d) => d.id === track.drum)?.gm ?? 36;
      for (let s = 0; s < n; s++) {
        if (!track.steps[s]) continue;
        const vel = Math.max(1, Math.min(127, Math.round(track.volume * 110)));
        events.push({ tick: s * stepTicks, bytes: [0x99, gm, vel] });
        events.push({ tick: s * stepTicks + 10, bytes: [0x89, gm, 0] });
      }
    }
    events.sort((a, b) => a.tick - b.tick);
    const body: number[] = [];
    let last = 0;
    for (const e of events) {
      body.push(...vlq(e.tick - last), ...e.bytes);
      last = e.tick;
    }
    body.push(0x00, 0xff, 0x2f, 0x00);
    chunks.push(body);
  }
  const bytes: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const push32 = (val: number) => {
    bytes.push((val >> 24) & 0xff, (val >> 16) & 0xff, (val >> 8) & 0xff, val & 0xff);
  };
  pushStr("MThd");
  push32(6);
  bytes.push(0, 1, (chunks.length >> 8) & 0xff, chunks.length & 0xff, (PPQ >> 8) & 0xff, PPQ & 0xff);
  for (const c of chunks) {
    pushStr("MTrk");
    push32(c.length);
    bytes.push(...c);
  }
  return new Blob([new Uint8Array(bytes)], { type: "audio/midi" });
}

/* ------------------------------------------------------------------ */
/* Studio component                                                    */
/* ------------------------------------------------------------------ */

let seedDoneMs = false;

export default function MusicStudioApp() {
  const phone = usePhoneLayout();
  const [songs, setSongs] = useState<MsSong[]>(() => loadSongs());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [masterVol, setMasterVol] = useState(0.9);
  const [exporting, setExporting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteSong, setConfirmDeleteSong] = useState(false);
  const [showAuto, setShowAuto] = useState(false);
  const [metronome, setMetronome] = useState<boolean>(() => {
    try { return (JSON.parse(localStorage.getItem(PREFS_KEY_MS) ?? "{}") as { metronome?: boolean }).metronome === true; } catch { return false; }
  });
  const [startStep, setStartStep] = useState(0);
  const [wavLoops, setWavLoops] = useState(1);
  const undoMsRef = useRef<string[]>([]);
  const redoMsRef = useRef<string[]>([]);
  const lastUndoMsRef = useRef(0);
  const songsRefMs = useRef<MsSong[]>([]);
  songsRefMs.current = songs;
  const importMsRef = useRef<HTMLInputElement | null>(null);
  const tapRef = useRef<number[]>([]);
  const autoPlayRef = useRef<string | null>(null);
  const auditionRef = useRef<AudioContext | null>(null);

  const toggleMetronome = useCallback(() => {
    setMetronome((v) => {
      const next = !v;
      try { localStorage.setItem(PREFS_KEY_MS, JSON.stringify({ metronome: next })); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const tapTempo = useCallback(() => {
    const now = performance.now();
    const taps = [...tapRef.current.filter((x) => now - x < 2500), now];
    tapRef.current = taps;
    const cur = songsRefMs.current.find((x) => x.id === currentId) ?? songsRefMs.current[0];
    if (taps.length >= 2 && cur) {
      const intervals: number[] = [];
      for (let i = 1; i < taps.length; i++) intervals.push(taps[i] - taps[i - 1]);
      const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const bpm = Math.max(40, Math.min(240, Math.round(60000 / avg)));
      const normalized = normalizeSong({ ...cur, bpm, updatedAt: Date.now() });
      setSongs((prev) => {
        const list = prev.map((x) => (x.id === normalized.id ? normalized : x));
        saveSongs(list);
        return list;
      });
    }
  }, [currentId]);

  const audition = useCallback((midi: number, wave: WaveKind) => {
    try {
      if (!auditionRef.current) auditionRef.current = new AudioContext();
      const ctx = auditionRef.current;
      void ctx.resume().catch(() => {});
      const g = ctx.createGain();
      g.gain.value = masterVolRef.current;
      g.connect(ctx.destination);
      playNote(ctx, g, midi, ctx.currentTime + 0.01, 0.35, wave, 0.5);
    } catch { /* audio unavailable */ }
  }, []);

  useEffect(() => {
    if (seedDoneMs) return;
    seedDoneMs = true;
    if (loadSongs().length === 0) {
      const demo = demoSong();
      saveSongs([demo]);
      setSongs([demo]);
      setCurrentId(demo.id);
    }
  }, []);

  const song = useMemo(
    () => songs.find((s) => s.id === currentId) ?? songs[0] ?? null,
    [songs, currentId],
  );
  useEffect(() => {
    if (song && currentId !== song.id) setCurrentId(song.id);
  }, [song, currentId]);
  useEffect(() => {
    if (song && !song.tracks.some((t) => t.id === selectedTrackId)) {
      setSelectedTrackId(song.tracks.find((t) => t.kind === "melody")?.id ?? song.tracks[0]?.id ?? null);
    }
  }, [song, selectedTrackId]);

  const updateSong = useCallback(
    (next: MsSong) => {
      const prevSong = songsRefMs.current.find((x) => x.id === next.id);
      const nowMs = Date.now();
      if (prevSong && nowMs - lastUndoMsRef.current > 900) {
        undoMsRef.current = [...undoMsRef.current, JSON.stringify(prevSong)].slice(-40);
        redoMsRef.current = [];
        lastUndoMsRef.current = nowMs;
      }
      const normalized = normalizeSong({ ...next, updatedAt: Date.now() });
      setSongs((prev) => {
        const list = prev.map((s) => (s.id === normalized.id ? normalized : s));
        saveSongs(list);
        return list;
      });
    },
    [],
  );

  const updateTrack = useCallback(
    (trackId: string, fn: (t: MsTrack) => MsTrack) => {
      if (!song) return;
      updateSong({
        ...song,
        tracks: song.tracks.map((t) => (t.id === trackId ? fn(t) : t)),
      });
    },
    [song, updateSong],
  );

  const undoSong = useCallback(() => {
    if (!song) return;
    const prev = undoMsRef.current[undoMsRef.current.length - 1];
    if (!prev) { setNotice(t("これ以上戻れません")); return; }
    undoMsRef.current = undoMsRef.current.slice(0, -1);
    redoMsRef.current = [...redoMsRef.current, JSON.stringify(song)].slice(-40);
    lastUndoMsRef.current = Date.now();
    try {
      const restored = normalizeSong(JSON.parse(prev) as MsSong);
      setSongs((list) => {
        const nl = list.map((x) => (x.id === restored.id ? restored : x));
        saveSongs(nl);
        return nl;
      });
    } catch { /* ignore */ }
  }, [song]);

  const redoSong = useCallback(() => {
    if (!song) return;
    const nxt = redoMsRef.current[redoMsRef.current.length - 1];
    if (!nxt) { setNotice(t("これ以上進めません")); return; }
    redoMsRef.current = redoMsRef.current.slice(0, -1);
    undoMsRef.current = [...undoMsRef.current, JSON.stringify(song)].slice(-40);
    lastUndoMsRef.current = Date.now();
    try {
      const restored = normalizeSong(JSON.parse(nxt) as MsSong);
      setSongs((list) => {
        const nl = list.map((x) => (x.id === restored.id ? restored : x));
        saveSongs(nl);
        return nl;
      });
    } catch { /* ignore */ }
  }, [song]);

  /* ---------------- transport ---------------- */
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const songRef = useRef<MsSong | null>(null);
  songRef.current = song;
  const masterVolRef = useRef(masterVol);
  masterVolRef.current = masterVol;

  const stop = useCallback(() => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
      masterRef.current = null;
    }
    setPlaying(false);
    setCurrentStep(-1);
  }, []);

  useEffect(() => stop, [stop]);

  const play = useCallback(() => {
    const s0 = songRef.current;
    if (!s0) return;
    stop();
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    const master = ctx.createGain();
    master.gain.value = masterVolRef.current;
    master.connect(ctx.destination);
    masterRef.current = master;
    void ctx.resume().catch(() => {});
    const n = totalSteps(s0);
    let step = Math.max(0, Math.min(startStep, n - 1));
    let nextTime = ctx.currentTime + 0.06;
    const queue: { step: number; at: number }[] = [];
    const tick = () => {
      const s = songRef.current;
      if (!s || ctxRef.current !== ctx) return;
      const stepDur = 60 / s.bpm / 4;
      while (nextTime < ctx.currentTime + 0.12) {
        scheduleStep(ctx, master, s, step % totalSteps(s), nextTime + swingOffset(s, step % totalSteps(s), stepDur), stepDur, { metronome });
        queue.push({ step: step % totalSteps(s), at: nextTime });
        nextTime += stepDur;
        step++;
      }
      while (queue.length > 0 && queue[0].at <= ctx.currentTime + 0.02) {
        setCurrentStep(queue.shift()!.step);
      }
    };
    void n;
    timerRef.current = window.setInterval(tick, 25);
    setPlaying(true);
  }, [stop, startStep, metronome]);

  // Auto-created songs start playing as soon as they become current.
  useEffect(() => {
    if (song && autoPlayRef.current === song.id) {
      autoPlayRef.current = null;
      play();
    }
  }, [song, play]);

  /* ---------------- song ops ---------------- */
  const newSong = useCallback(() => {
    const steps = 16;
    const s: MsSong = normalizeSong({
      id: newId(),
      name: t("新しい曲"),
      bpm: 112,
      beatsPerBar: 4,
      bars: 1,
      tracks: [blankTrack("melody", steps, 1), blankTrack("drum", steps, 1)],
      updatedAt: Date.now(),
    });
    const list = [s, ...loadSongs()];
    saveSongs(list);
    setSongs(list);
    setCurrentId(s.id);
  }, []);

  const duplicateSong = useCallback(() => {
    if (!song) return;
    const copy: MsSong = {
      ...song,
      id: newId(),
      name: t("{song.name} のコピー", { "song.name": song.name }),
      tracks: song.tracks.map((t) => ({ ...t, id: newId(), notes: [...t.notes], steps: [...t.steps] })),
      updatedAt: Date.now(),
    };
    const list = [copy, ...loadSongs()];
    saveSongs(list);
    setSongs(list);
    setCurrentId(copy.id);
  }, [song]);

  const generateAuto = useCallback((style: AutoStyle) => {
    const s = generateAutoSong(style);
    const list = [s, ...loadSongs()];
    saveSongs(list);
    setSongs(list);
    setCurrentId(s.id);
    setStartStep(0);
    setShowAuto(false);
    autoPlayRef.current = s.id;
    setNotice(t("「{style}」風の曲を自動作成しました", { "style": t(style.name) }));
  }, []);

  const deleteSong = useCallback(() => {
    if (!song) return;
    const list = loadSongs().filter((s) => s.id !== song.id);
    saveSongs(list);
    setSongs(list);
    setCurrentId(list[0]?.id ?? null);
    setConfirmDeleteSong(false);
  }, [song]);

  /* ---------------- export ---------------- */
  const exportWav = useCallback(async () => {
    if (!song) return;
    setExporting(t("WAVを書き出しています…"));
    try {
      const stepDur = 60 / song.bpm / 4;
      const n = totalSteps(song);
      const loops = Math.max(1, Math.min(8, wavLoops));
      const duration = stepDur * n * loops + 0.3;
      const offline = new OfflineAudioContext(2, Math.ceil(duration * 44100), 44100);
      const master = offline.createGain();
      master.gain.value = masterVolRef.current;
      master.connect(offline.destination);
      for (let s = 0; s < n * loops; s++) {
        const step = s % n;
        scheduleStep(offline, master, song, step, s * stepDur + swingOffset(song, step, stepDur), stepDur, { metronome });
      }
      const rendered = await offline.startRendering();
      downloadBlob(audioBufferToWav(rendered), `${song.name.replace(/[\\/:*?"<>|]/g, "_")}.wav`);
      setNotice(t("WAVを書き出しました（{loops}ループ分）", { "loops": loops }));
    } catch {
      setNotice(t("WAVの書き出しに失敗しました"));
    } finally {
      setExporting(null);
    }
  }, [song, wavLoops]);

  const exportMidi = useCallback(() => {
    if (!song) return;
    downloadBlob(songToMidi(song), `${song.name.replace(/[\\/:*?"<>|]/g, "_")}.mid`);
    setNotice(t("MIDIファイルを書き出しました"));
  }, [song]);

  const exportSongJson = useCallback(() => {
    if (!song) return;
    downloadBlob(
      new Blob([JSON.stringify({ kind: "webos-musicstudio-song", version: 1, song }, null, 2)], { type: "application/json" }),
      `${song.name.replace(/[\\/:*?"<>|]/g, "_")}.webos-song.json`,
    );
    setNotice(t("曲データを書き出しました"));
  }, [song]);

  const importSongJson = useCallback((file: File) => {
    void file.text().then((text) => {
      const parsed = JSON.parse(text) as { song?: MsSong } | MsSong;
      const raw = (parsed as { song?: MsSong }).song ?? (parsed as MsSong);
      if (!raw || typeof raw !== "object" || !Array.isArray(raw.tracks)) {
        setNotice(t("読み込める曲データが入っていませんでした"));
        return;
      }
      const imported: MsSong = normalizeSong({
        ...raw,
        id: newId(),
        name: typeof raw.name === "string" && raw.name ? raw.name : t("読み込んだ曲"),
        bpm: Math.max(40, Math.min(240, raw.bpm || 112)),
        beatsPerBar: raw.beatsPerBar === 3 ? 3 : 4,
        bars: [1, 2, 4].includes(raw.bars) ? raw.bars : 1,
        tracks: raw.tracks.map((tr) => ({ ...tr, id: newId() })),
        updatedAt: Date.now(),
      });
      const list = [imported, ...loadSongs()];
      saveSongs(list);
      setSongs(list);
      setCurrentId(imported.id);
      setNotice(t("曲を読み込みました"));
    }).catch(() => setNotice(t("ファイルの読み込みに失敗しました（JSON形式ではありません）")));
  }, []);

  const trackOps = {
    transpose: (delta: number) => {
      if (!selectedTrack || selectedTrack.kind !== "melody") return;
      updateTrack(selectedTrack.id, (tr) => ({
        ...tr,
        notes: tr.notes.map((m) => (m == null ? null : Math.max(PIANO_LOW, Math.min(PIANO_HIGH, m + delta)))),
      }));
    },
    shift: (dir: 1 | -1) => {
      if (!selectedTrack) return;
      updateTrack(selectedTrack.id, (tr) => {
        if (tr.kind === "drum") {
          const steps = [...tr.steps];
          if (dir === 1) steps.unshift(steps.pop() ?? false); else steps.push(steps.shift() ?? false);
          return { ...tr, steps };
        }
        const notes = [...tr.notes];
        if (dir === 1) notes.unshift(notes.pop() ?? null); else notes.push(notes.shift() ?? null);
        return { ...tr, notes };
      });
    },
    reverse: () => {
      if (!selectedTrack) return;
      updateTrack(selectedTrack.id, (tr) => ({
        ...tr,
        notes: [...tr.notes].reverse(),
        steps: [...tr.steps].reverse(),
      }));
    },
    invert: () => {
      if (!selectedTrack || selectedTrack.kind !== "melody") return;
      updateTrack(selectedTrack.id, (tr) => ({
        ...tr,
        notes: tr.notes.map((m) =>
          m == null ? null : Math.max(PIANO_LOW, Math.min(PIANO_HIGH, PIANO_HIGH + PIANO_LOW - m)),
        ),
      }));
    },
    transposeAll: (delta: number) => {
      if (!song) return;
      updateSong({
        ...song,
        tracks: song.tracks.map((tr) =>
          tr.kind !== "melody"
            ? tr
            : { ...tr, notes: tr.notes.map((m) => (m == null ? null : Math.max(PIANO_LOW, Math.min(PIANO_HIGH, m + delta)))) },
        ),
      });
      setNotice(t("全メロディトラックを{delta}半音移調しました", { "delta": delta > 0 ? `+${delta}` : `${delta}` }));
    },
    clear: () => {
      if (!selectedTrack) return;
      updateTrack(selectedTrack.id, (tr) => ({
        ...tr,
        notes: tr.notes.map(() => null),
        steps: tr.steps.map(() => false),
      }));
    },
    randomMelody: () => {
      if (!selectedTrack || selectedTrack.kind !== "melody") return;
      const scale = [0, 2, 4, 7, 9];
      const base = 60;
      updateTrack(selectedTrack.id, (tr) => ({
        ...tr,
        notes: tr.notes.map((_, i) => {
          if (i % 2 === 1) return null;
          if (Math.random() < 0.25) return null;
          const deg = scale[Math.floor(Math.random() * scale.length)];
          const oct = Math.random() < 0.2 ? 12 : 0;
          return base + deg + oct;
        }),
      }));
    },
    randomDrums: () => {
      if (!selectedTrack || selectedTrack.kind !== "drum") return;
      updateTrack(selectedTrack.id, (tr) => ({
        ...tr,
        steps: tr.steps.map((_, i) => {
          if (tr.drum === "kick") return i % 8 === 0 || (i % 8 === 6 && Math.random() < 0.4);
          if (tr.drum === "snare") return i % 8 === 4;
          return i % 2 === 0 ? Math.random() < 0.8 : Math.random() < 0.25;
        }),
      }));
    },
    chords: () => {
      if (!selectedTrack || selectedTrack.kind !== "melody") return;
      const prog = [48, 43, 45, 41]; // C G Am F roots per bar (16 steps each max)
      updateTrack(selectedTrack.id, (tr) => {
        const notes = [...tr.notes];
        const stepsPerBar = (song?.beatsPerBar ?? 4) * 4;
        for (let i = 0; i < notes.length; i++) {
          const bar = Math.floor(i / stepsPerBar);
          const root = prog[bar % prog.length] + 12;
          if (i % 4 === 0) notes[i] = root + 4;
          else if (i % 4 === 2) notes[i] = root + 7;
        }
        return { ...tr, notes };
      });
    },
  };

  if (!song) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-200">
        <LucideGlyph name="piano" size={36} />
        <p className="text-sm">{t("曲がありません")}</p>
        <button
          type="button"
          onClick={newSong}
          className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
        >
          {t("新しい曲を作る")}</button>
      </div>
    );
  }

  const n = totalSteps(song);
  const selectedTrack = song.tracks.find((t) => t.id === selectedTrackId) ?? null;
  const stepWidth = phone ? 24 : 30;

  const beatHeader = (
    <div className="flex" style={{ marginLeft: phone ? 0 : undefined }}>
      {Array.from({ length: n }, (_, s) => (
        <div
          key={s}
          className={`shrink-0 text-center text-[9px] ${
            s % 4 === 0 ? "font-bold text-slate-600 dark:text-slate-300" : "text-slate-600"
          } ${playing && currentStep === s ? "text-rose-300" : ""}`}
          style={{ width: stepWidth }}
        >
          {s % 4 === 0 ? s / 4 + 1 : "·"}
        </div>
      ))}
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* header / transport */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2">
        <LucideGlyph name="piano" size={18} />
        <select
          value={song.id}
          onChange={(e) => {
            stop();
            setCurrentId(e.target.value);
          }}
          className="max-w-44 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100"
          aria-label={t("曲")}
        >
          {songs.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          value={song.name}
          onChange={(e) => updateSong({ ...song, name: e.target.value })}
          className="min-w-24 flex-1 rounded bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-sm font-bold ring-1 ring-slate-300 dark:ring-slate-700 outline-none focus:ring-rose-500 sm:max-w-48"
          aria-label={t("曲名")}
        />
        <button type="button" onClick={newSong} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {t("＋ 新規")}</button>
        <button type="button" onClick={duplicateSong} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {t("複製")}</button>
        <button
          type="button"
          onClick={() => setShowAuto((v) => !v)}
          aria-expanded={showAuto}
          className={`rounded px-2 py-1.5 text-xs font-bold ring-1 ${showAuto ? "bg-amber-500 text-slate-900 ring-amber-500" : "bg-gradient-to-r from-rose-600 to-amber-500 text-white ring-transparent hover:opacity-90"}`}
        >
          {<I18nText jp={"自動作成"} />}</button>
        {confirmDeleteSong ? (
          <button type="button" onClick={deleteSong} className="rounded bg-red-600 px-2 py-1.5 text-xs font-bold text-white">
            {t("本当に削除")}</button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setConfirmDeleteSong(true);
              setTimeout(() => setConfirmDeleteSong(false), 3000);
            }}
            className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1.5 text-xs font-semibold text-red-300 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
          >
            {t("削除")}</button>
        )}
        <span className="mx-1 h-6 w-px bg-slate-100 dark:bg-slate-800" />
        {playing ? (
          <button type="button" onClick={stop} className="rounded-lg bg-slate-100 px-4 py-1.5 text-sm font-bold text-slate-900">
            {<I18nText jp={"停止"} />}</button>
        ) : (
          <button type="button" onClick={play} className="rounded-lg bg-rose-600 px-4 py-1.5 text-sm font-bold text-white hover:bg-rose-500">
            {<I18nText jp={"再生"} />}</button>
        )}
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          {t("テンポ")}<input
            type="range"
            min={40}
            max={240}
            value={song.bpm}
            onChange={(e) => updateSong({ ...song, bpm: Number(e.target.value) })}
            className="w-24 accent-rose-500"
          />
          <input
            type="number"
            min={40}
            max={240}
            value={song.bpm}
            onChange={(e) =>
              updateSong({ ...song, bpm: Math.max(40, Math.min(240, Number(e.target.value) || 112)) })
            }
            className="w-14 rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-right tabular-nums"
            aria-label="BPM"
          />
          BPM
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          {t("拍子")}<select
            value={song.beatsPerBar}
            onChange={(e) => updateSong({ ...song, beatsPerBar: Number(e.target.value) === 3 ? 3 : 4 })}
            className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-1"
          >
            <option value={4}>4/4</option>
            <option value={3}>3/4</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          {t("小節")}<select
            value={song.bars}
            onChange={(e) => updateSong({ ...song, bars: Number(e.target.value) })}
            className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-1"
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={4}>4</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          {t("音量")}<input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={masterVol}
            onChange={(e) => {
              const v = Number(e.target.value);
              setMasterVol(v);
              if (masterRef.current) masterRef.current.gain.value = v;
            }}
            className="w-16 accent-rose-500"
          />
        </label>
        <span className="mx-1 h-6 w-px bg-slate-100 dark:bg-slate-800" />
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
          {t("ループ")}<select
            value={wavLoops}
            onChange={(e) => setWavLoops(Number(e.target.value))}
            className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-1"
            aria-label={t("WAVのループ回数")}
          >
            <option value={1}>×1</option>
            <option value={2}>×2</option>
            <option value={4}>×4</option>
            <option value={8}>×8</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => void exportWav()}
          disabled={exporting != null}
          className="rounded bg-sky-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-600 disabled:opacity-50"
        >
          {t("WAV書き出し")}</button>
        <button
          type="button"
          onClick={exportMidi}
          className="rounded bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
        >
          {t("MIDI書き出し")}</button>
        {(notice || exporting) && (
          <span className="w-full text-[11px] text-amber-300">{exporting ?? notice}</span>
        )}
      </div>

      {/* auto compose style picker */}
      {showAuto && (
        <div className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 pb-2">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{t("スタイルを選ぶと曲を自動で作ります")}</p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{t("選ぶたびに違う曲ができます")}</span>
            <button
              type="button"
              onClick={() => setShowAuto(false)}
              className="ml-auto rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
            >
              {t("閉じる")}</button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AUTO_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => generateAuto(st)}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 ring-1 ring-slate-300 dark:ring-slate-700 transition hover:bg-rose-600 hover:text-white hover:ring-rose-500"
              >
                {t(st.name)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* B10 toolbar: history / groove / data */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/50 px-3 py-1.5">
        <button type="button" onClick={undoSong} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {<I18nText jp={"元に戻す"} />}</button>
        <button type="button" onClick={redoSong} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {<I18nText jp={"やり直す"} />}</button>
        <button type="button" onClick={tapTempo} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {t("タップテンポ")}</button>
        <button
          type="button"
          onClick={toggleMetronome}
          aria-pressed={metronome}
          className={`rounded px-2 py-1 text-[11px] font-bold ring-1 ${metronome ? "bg-rose-600 text-white ring-rose-600" : "bg-slate-100 dark:bg-slate-800 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"}`}
        >
          {t("メトロノーム")}</button>
        <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
          {t("スウィング")}<input
            type="range" min={0} max={0.5} step={0.05}
            value={song.swing ?? 0}
            onChange={(e) => updateSong({ ...song, swing: Number(e.target.value) })}
            className="w-20 accent-rose-500"
          />
          <span className="tabular-nums">{Math.round((song.swing ?? 0) * 100)}%</span>
        </label>
        <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
          {t("開始ステップ")}<input
            type="number" min={1} max={n}
            value={startStep + 1}
            onChange={(e) => setStartStep(Math.max(0, Math.min(n - 1, (Number(e.target.value) || 1) - 1)))}
            className="w-14 rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-right tabular-nums"
          />
        </label>
        <span className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
          {t("全体移調")}
          <button type="button" onClick={() => trackOps.transposeAll(-1)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("−半音")}</button>
          <button type="button" onClick={() => trackOps.transposeAll(1)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("＋半音")}</button>
        </span>
        <span className="h-5 w-px bg-slate-700" />
        <button type="button" onClick={exportSongJson} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {t("曲データ書き出し")}</button>
        <button type="button" onClick={() => importMsRef.current?.click()} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">
          {t("曲データ読み込み")}</button>
        <input
          ref={importMsRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importSongJson(f);
            e.target.value = "";
          }}
        />
        <span className="ml-auto flex gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
          <span className="rounded-full bg-white/5 px-2 py-0.5 ring-1 ring-white/10">
            {t("長さ {sec}秒", { "sec": ((60 / song.bpm / 4) * n).toFixed(1) })}</span>
          <span className="rounded-full bg-white/5 px-2 py-0.5 ring-1 ring-white/10">
            {t("音符 {count}個", { "count": song.tracks.reduce((a, tr) => a + (tr.kind === "melody" ? tr.notes.filter((x) => x != null).length : tr.steps.filter(Boolean).length), 0) })}</span>
          <span className="rounded-full bg-white/5 px-2 py-0.5 ring-1 ring-white/10">
            {t("{count}トラック", { "count": song.tracks.length })}</span>
        </span>
      </div>

      {/* tracks */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="overflow-x-auto p-3">
          <div style={{ minWidth: `${n * stepWidth + (phone ? 0 : 190)}px` }}>
            {!phone && <div style={{ paddingLeft: 198 }}>{beatHeader}</div>}
            <div className="flex flex-col gap-2">
              {song.tracks.map((track) => (
                <div
                  key={track.id}
                  className={`flex gap-2 rounded-xl p-2 ring-1 ${
                    selectedTrackId === track.id ? "bg-white/5 ring-rose-500/50" : "bg-slate-100 dark:bg-slate-900/60 ring-slate-800"
                  }`}
                >
                  {/* track header */}
                  <div className={`${phone ? "w-full" : "w-[182px] shrink-0"} flex flex-col gap-1`}>
                    <div className="flex items-center gap-1">
                      <input
                        value={track.name}
                        onChange={(e) => updateTrack(track.id, (t) => ({ ...t, name: e.target.value }))}
                        className="min-w-0 flex-1 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-xs font-bold outline-none"
                        aria-label={t("トラック名")}
                      />
                      <button
                        type="button"
                        onClick={() => updateTrack(track.id, (t) => ({ ...t, muted: !t.muted }))}
                        className={`rounded px-1.5 py-1 text-[10px] font-bold ${track.muted ? "bg-red-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                        title={t("ミュート")}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTrack(track.id, (t) => ({ ...t, solo: !t.solo }))}
                        className={`rounded px-1.5 py-1 text-[10px] font-bold ${track.solo ? "bg-amber-500 text-slate-900" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                        title={t("ソロ")}
                      >
                        S
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSong({ ...song, tracks: song.tracks.filter((t) => t.id !== track.id) })
                        }
                        className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-1 text-[10px] text-red-300"
                        title={t("トラックを削除")}
                      >
                        <LucideGlyph name="trash-2" size={12} />
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      {track.kind === "melody" ? (
                        <select
                          value={track.wave}
                          onChange={(e) => updateTrack(track.id, (t) => ({ ...t, wave: e.target.value as WaveKind }))}
                          className="min-w-0 flex-1 rounded bg-slate-100 dark:bg-slate-800 px-1 py-1 text-[11px]"
                          aria-label={t("音色")}
                        >
                          {WAVES.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          value={track.drum}
                          onChange={(e) => updateTrack(track.id, (t) => ({ ...t, drum: e.target.value as DrumKind }))}
                          className="min-w-0 flex-1 rounded bg-slate-100 dark:bg-slate-800 px-1 py-1 text-[11px]"
                          aria-label={t("ドラムの種類")}
                        >
                          {DRUMS.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={track.volume}
                        onChange={(e) => updateTrack(track.id, (t) => ({ ...t, volume: Number(e.target.value) }))}
                        className="w-14 accent-rose-500"
                        aria-label={t("トラック音量")}
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-bold text-slate-500">L</span>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.1}
                        value={track.pan ?? 0}
                        onChange={(e) => updateTrack(track.id, (t) => ({ ...t, pan: Number(e.target.value) }))}
                        className="min-w-0 flex-1 accent-sky-500"
                        aria-label={t("パン（左右）")}
                      />
                      <span className="text-[9px] font-bold text-slate-500">R</span>
                      <button
                        type="button"
                        title={t("トラックを複製")}
                        className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-700 dark:text-slate-200"
                        onClick={() =>
                          updateSong({
                            ...song,
                            tracks: song.tracks.flatMap((tr) =>
                              tr.id === track.id
                                ? [tr, { ...tr, id: newId(), name: t("{name} のコピー", { "name": tr.name }), notes: [...tr.notes], steps: [...tr.steps] }]
                                : [tr],
                            ),
                          })
                        }
                      >
                        ⧉
                      </button>
                      <button
                        type="button"
                        title={t("上へ移動")}
                        className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-700 dark:text-slate-200 disabled:opacity-40"
                        disabled={song.tracks[0]?.id === track.id}
                        onClick={() => {
                          const idx = song.tracks.findIndex((tr) => tr.id === track.id);
                          if (idx <= 0) return;
                          const tracks = [...song.tracks];
                          [tracks[idx - 1], tracks[idx]] = [tracks[idx], tracks[idx - 1]];
                          updateSong({ ...song, tracks });
                        }}
                      >
                        <LucideGlyph name="chevron-up" size={12} />
                      </button>
                      <button
                        type="button"
                        title={t("下へ移動")}
                        className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-700 dark:text-slate-200 disabled:opacity-40"
                        disabled={song.tracks[song.tracks.length - 1]?.id === track.id}
                        onClick={() => {
                          const idx = song.tracks.findIndex((tr) => tr.id === track.id);
                          if (idx < 0 || idx >= song.tracks.length - 1) return;
                          const tracks = [...song.tracks];
                          [tracks[idx + 1], tracks[idx]] = [tracks[idx], tracks[idx + 1]];
                          updateSong({ ...song, tracks });
                        }}
                      >
                        <LucideGlyph name="chevron-down" size={12} />
                      </button>
                    </div>
                    {track.kind === "melody" && (
                      <button
                        type="button"
                        onClick={() => setSelectedTrackId(track.id)}
                        className={`rounded px-2 py-1 text-[11px] font-bold ${
                          selectedTrackId === track.id ? "bg-rose-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {<I18nText jp={"ピアノロールで編集"} />}</button>
                    )}
                  </div>
                  {/* step lane */}
                  {!phone && (
                    <div className="flex items-start pt-0.5">
                      {track.kind === "drum"
                        ? track.steps.map((on, s) => (
                            <button
                              key={s}
                              type="button"
                              aria-label={t("{track.name} ステップ{step}", { "track.name": track.name, "step": s + 1 })}
                              aria-pressed={on}
                              onClick={() =>
                                updateTrack(track.id, (t) => {
                                  const steps = [...t.steps];
                                  steps[s] = !steps[s];
                                  return { ...t, steps };
                                })
                              }
                              style={{ width: stepWidth - 4 }}
                              className={`mx-[2px] h-9 shrink-0 rounded-md transition ${
                                on
                                  ? "bg-rose-500"
                                  : s % 4 === 0
                                    ? "bg-slate-600/70 hover:bg-slate-500"
                                    : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-600"
                              } ${playing && currentStep === s ? "ring-2 ring-white/80" : ""}`}
                            />
                          ))
                        : track.notes.map((midi, s) => (
                            <button
                              key={s}
                              type="button"
                              aria-label={t("{track.name} ステップ{step}{noteSuffix}", { "track.name": track.name, "step": s + 1, "noteSuffix": midi != null ? ` ${noteName(midi)}` : "" })}
                              onClick={() => setSelectedTrackId(track.id)}
                              style={{ width: stepWidth - 4 }}
                              className={`mx-[2px] flex h-9 shrink-0 items-end justify-center rounded-md pb-0.5 text-[8px] font-bold ${
                                midi != null
                                  ? "bg-sky-500 text-white"
                                  : s % 4 === 0
                                    ? "bg-slate-600/70"
                                    : "bg-slate-100 dark:bg-slate-800"
                              } ${playing && currentStep === s ? "ring-2 ring-white/80" : ""}`}
                            >
                              {midi != null ? noteName(midi) : ""}
                            </button>
                          ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {phone && (
              <p className="pt-2 text-[11px] text-slate-500">
                {t("スマホでは下のピアノロール／ステップ編集を使ってください（ドラムはトラックを選ぶと下にステップが出ます）。")}</p>
            )}
          </div>
        </div>

        {/* add track */}
        <div className="flex gap-2 px-3 pb-3">
          <button
            type="button"
            onClick={() =>
              updateSong({ ...song, tracks: [...song.tracks, blankTrack("melody", n, song.tracks.length + 1)] })
            }
            className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
          >
            {t("＋ メロディトラック")}</button>
          <button
            type="button"
            onClick={() =>
              updateSong({ ...song, tracks: [...song.tracks, blankTrack("drum", n, song.tracks.length + 1)] })
            }
            className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700"
          >
            {t("＋ ドラムトラック")}</button>
        </div>

        {/* piano roll / drum editor for the selected track */}
        {selectedTrack && (
          <div className="border-t border-slate-200 dark:border-slate-800 p-3">
            <p className="pb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              {selectedTrack.kind === "melody"
                ? <I18nText jp={"ピアノロール — {selectedTrack.name}（マスをタップで音を置く／消す）"} params={{ "selectedTrack.name": selectedTrack.name }} />
                : <I18nText jp={"ステップ — {selectedTrack.name}（マスをタップでオン／オフ）"} params={{ "selectedTrack.name": selectedTrack.name }} />}
            </p>
            <div className="flex flex-wrap gap-1.5 pb-2">
              {selectedTrack.kind === "melody" && (
                <>
                  <button type="button" onClick={() => trackOps.transpose(-12)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("−1オクターブ")}</button>
                  <button type="button" onClick={() => trackOps.transpose(-1)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("−半音")}</button>
                  <button type="button" onClick={() => trackOps.transpose(1)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("＋半音")}</button>
                  <button type="button" onClick={() => trackOps.transpose(12)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("＋1オクターブ")}</button>
                  <button type="button" onClick={trackOps.randomMelody} className="rounded bg-rose-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-600">{<I18nText jp={"ランダムメロディ"} />}</button>
                  <button type="button" onClick={trackOps.chords} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("コード進行を入れる")}</button>
                </>
              )}
              {selectedTrack.kind === "drum" && (
                <button type="button" onClick={trackOps.randomDrums} className="rounded bg-rose-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-600">{<I18nText jp={"定番パターン"} />}</button>
              )}
              <button type="button" onClick={trackOps.reverse} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("⇋ 前後反転")}</button>
              {selectedTrack.kind === "melody" && (
                <button type="button" onClick={trackOps.invert} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("⇅ 音高反転")}</button>
              )}
              <button type="button" onClick={() => trackOps.shift(-1)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("← 1ステップずらす")}</button>
              <button type="button" onClick={() => trackOps.shift(1)} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("→ 1ステップずらす")}</button>
              <button type="button" onClick={trackOps.clear} className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-red-300 ring-1 ring-slate-300 dark:ring-slate-700 hover:bg-slate-700">{t("トラックを空にする")}</button>
            </div>
            <div className="overflow-auto rounded-xl bg-slate-100 dark:bg-slate-900/60 p-2 ring-1 ring-slate-800" style={{ maxHeight: 340 }}>
              {selectedTrack.kind === "drum" ? (
                <div className="flex">
                  {selectedTrack.steps.map((on, s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={on}
                      aria-label={t("ステップ{step}", { "step": s + 1 })}
                      onClick={() =>
                        updateTrack(selectedTrack.id, (t) => {
                          const steps = [...t.steps];
                          steps[s] = !steps[s];
                          return { ...t, steps };
                        })
                      }
                      style={{ width: stepWidth - 4 }}
                      className={`mx-[2px] h-11 shrink-0 rounded-md ${
                        on ? "bg-rose-500" : s % 4 === 0 ? "bg-slate-600/70 hover:bg-slate-500" : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-600"
                      } ${playing && currentStep === s ? "ring-2 ring-white/80" : ""}`}
                    />
                  ))}
                </div>
              ) : (
                <div style={{ minWidth: `${n * stepWidth + 44}px` }}>
                  {Array.from({ length: PIANO_HIGH - PIANO_LOW + 1 }, (_, i) => PIANO_HIGH - i).map((midi) => {
                    const isBlack = NOTE_NAMES[midi % 12].includes("#");
                    const isC = midi % 12 === 0;
                    return (
                      <div key={midi} className="flex items-center">
                        <span
                          className={`w-10 shrink-0 pr-1 text-right text-[9px] ${
                            isC ? "font-bold text-slate-700 dark:text-slate-200" : "text-slate-500"
                          }`}
                        >
                          {noteName(midi)}
                        </span>
                        {selectedTrack.notes.map((cur, s) => {
                          const on = cur === midi;
                          return (
                            <button
                              key={s}
                              type="button"
                              aria-label={t("{note} ステップ{step}", { "note": noteName(midi), "step": s + 1 })}
                              aria-pressed={on}
                              onClick={() => {
                                if (selectedTrack.notes[s] !== midi) audition(midi, selectedTrack.wave);
                                updateTrack(selectedTrack.id, (t) => {
                                  const notes = [...t.notes];
                                  notes[s] = notes[s] === midi ? null : midi;
                                  return { ...t, notes };
                                });
                              }}
                              style={{ width: stepWidth - 4 }}
                              className={`mx-[2px] my-[1px] h-[15px] shrink-0 rounded-[3px] ${
                                on
                                  ? "bg-sky-400"
                                  : isBlack
                                    ? "bg-slate-100 dark:bg-slate-800 hover:bg-slate-600"
                                    : "bg-slate-700/60 hover:bg-slate-500"
                              } ${playing && currentStep === s ? "ring-1 ring-white/80" : ""}`}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
